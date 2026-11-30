#!/usr/bin/env python3
"""
Agente de AlfaVía: se instala en cada computadora y envía datos REALES.
  · Cada 2 s: rendimiento en vivo (CPU, memoria, discos, red, GPU, procesos) para el panel «en vivo».
  · Cada 30 s: latido con métricas, hardware y dispositivos conectados (alimenta telemetría, alertas y el modelo de IA).
  · Al iniciar y cada hora: hardware real (placa base, BIOS, procesador, módulos de RAM, GPU, discos).
  · Solo si alguien autorizado observa la pantalla: muestra un AVISO VISIBLE y envía capturas.

Uso:  py agent.py --config config.json
Requisitos: Python 3.9+, pip install -r requirements.txt  (psutil, requests, pillow)
"""
import argparse, base64, io, json, os, platform, re, shutil, socket, subprocess, sys, time

ES_WIN = platform.system() == "Windows"
SIN_VENTANA = {"creationflags": 0x08000000} if ES_WIN else {}      # evita que parpadee una consola
VENTANA_LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "agent.log")


def log(*partes):
    """Escribe en pantalla (si hay consola) y en agent.log. Con el agente en segundo plano, el archivo es la única forma de ver qué pasa."""
    linea = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] " + " ".join(str(x) for x in partes)
    try:
        print(linea)
    except Exception:
        pass
    try:
        if os.path.exists(VENTANA_LOG) and os.path.getsize(VENTANA_LOG) > 200_000:
            os.replace(VENTANA_LOG, VENTANA_LOG + ".1")
        with open(VENTANA_LOG, "a", encoding="utf-8") as f:
            f.write(linea + "\n")
    except Exception:
        pass


# ------------------------------------------------------------------ aviso visible (misma ventana de siempre)
def modo_aviso(observador, motivo):
    import tkinter as tk
    w = tk.Tk(); w.overrideredirect(True); w.attributes("-topmost", True); w.configure(bg="#d7191f")
    w.geometry(f"{w.winfo_screenwidth()}x30+0+0")
    tk.Label(w, bg="#d7191f", fg="white", font=("Segoe UI", 11, "bold"),
             text=f"AlfaVía: tu pantalla está siendo observada por {observador}. Motivo: {motivo}").pack(expand=True)
    w.mainloop()


if len(sys.argv) >= 2 and sys.argv[1] == "--aviso":
    modo_aviso(sys.argv[2] if len(sys.argv) > 2 else "", sys.argv[3] if len(sys.argv) > 3 else "")
    sys.exit(0)

import psutil, requests  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--config", default="config.json")
ARGS = ap.parse_args()
BASE = os.path.dirname(os.path.abspath(__file__))
CFG = json.load(open(ARGS.config if os.path.isabs(ARGS.config) else os.path.join(BASE, ARGS.config), encoding="utf-8"))
SERVIDOR = (CFG.get("servidor") or CFG.get("url") or "").rstrip("/")
TOKEN = CFG["token"]
EQUIPO = CFG.get("equipo", "")
if not SERVIDOR:
    sys.exit("config.json no tiene «servidor».")
API = SERVIDOR if SERVIDOR.endswith("/api/agent") else (SERVIDOR[:-4] if SERVIDOR.endswith("/api") else SERVIDOR) + "/api/agent"
H = {"X-Agent-Token": TOKEN}
VIVO_SEG = max(1.0, float(CFG.get("intervalo_vivo_seg", 2)))
LATIDO_SEG = max(5, int(CFG.get("intervalo_seg", 30)))
VERSION = "2.1.0"
BASURA = ("o.e.m", "default string", "to be filled", "system manufacturer", "system product name", "none", "not applicable", "n/a", "0000")


def limpio(s):
    s = (str(s) if s is not None else "").strip()
    return None if not s or any(b in s.lower() for b in BASURA) else s


def lista(x):
    return x if isinstance(x, list) else ([] if x is None else [x])


# ------------------------------------------------------------------ hardware (una vez por hora)
PS_HW = r"""
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$o=[ordered]@{}
$o.cs=Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer,Model,TotalPhysicalMemory
$o.board=Get-CimInstance Win32_BaseBoard | Select-Object Manufacturer,Product,Version,SerialNumber
$o.bios=Get-CimInstance Win32_BIOS | Select-Object Manufacturer,SMBIOSBIOSVersion,SerialNumber,@{n='Fecha';e={if($_.ReleaseDate){$_.ReleaseDate.ToString('yyyy-MM-dd')}}}
$o.cpu=Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed
$o.ram=Get-CimInstance Win32_PhysicalMemory | Select-Object Manufacturer,PartNumber,Capacity,Speed,ConfiguredClockSpeed,DeviceLocator
$o.gpu=Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM,DriverVersion
$o.disk=Get-PhysicalDisk | Select-Object FriendlyName,MediaType,BusType,Size,HealthStatus
$o.os=Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,OSArchitecture
$o | ConvertTo-Json -Depth 4 -Compress
"""


def ps_json(script):
    cod = base64.b64encode(script.encode("utf-16-le")).decode()
    out = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-EncodedCommand", cod],
                         capture_output=True, timeout=60, **SIN_VENTANA).stdout.decode("utf-8", "replace")
    return json.loads(out[out.index("{"):])


def gb(n):
    return round(float(n) / 1024 ** 3, 1) if n else None


def mac_principal():
    try:
        for nombre, dirs in psutil.net_if_addrs().items():
            st = psutil.net_if_stats().get(nombre)
            if not st or not st.isup or nombre == "lo" or re.search(r"loopback|virtual|vmware|vbox|hyper-v|bluetooth|docker|veth", nombre, re.I):
                continue
            for d in dirs:
                if d.family == psutil.AF_LINK and re.match(r"^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$", d.address) and d.address.strip("0:-") != "":
                    return d.address.replace("-", ":").upper()
    except Exception:
        pass
    return None


def hardware_windows():
    r = ps_json(PS_HW)
    cs, bd, bi, cpu = r.get("cs") or {}, r.get("board") or {}, r.get("bios") or {}, lista(r.get("cpu"))
    rams, gpus, discos, so = lista(r.get("ram")), lista(r.get("gpu")), lista(r.get("disk")), r.get("os") or {}
    cpu0 = cpu[0] if cpu else {}
    hw = {
        "equipo": {"fabricante": limpio(cs.get("Manufacturer")) or limpio(bd.get("Manufacturer")), "modelo": limpio(cs.get("Model")) or limpio(bd.get("Product")),
                   "serie": limpio(bi.get("SerialNumber")) or limpio(bd.get("SerialNumber"))},
        "placa": {"fabricante": limpio(bd.get("Manufacturer")), "modelo": limpio(bd.get("Product")), "version": limpio(bd.get("Version")), "serie": limpio(bd.get("SerialNumber"))},
        "bios": {"fabricante": limpio(bi.get("Manufacturer")), "version": limpio(bi.get("SMBIOSBIOSVersion")), "fecha": bi.get("Fecha")},
        "cpu": {"nombre": re.sub(r"\s+", " ", cpu0.get("Name", "")).strip() or None, "nucleos": cpu0.get("NumberOfCores"),
                "hilos": cpu0.get("NumberOfLogicalProcessors"), "mhz_max": cpu0.get("MaxClockSpeed")},
        "ram": {"total_gb": gb(cs.get("TotalPhysicalMemory")),
                "modulos": [{"fabricante": limpio(m.get("Manufacturer")), "parte": limpio(m.get("PartNumber")), "gb": gb(m.get("Capacity")),
                             "mhz": m.get("ConfiguredClockSpeed") or m.get("Speed"), "ranura": limpio(m.get("DeviceLocator"))} for m in rams]},
        "gpus": [{"nombre": g.get("Name"), "vram_gb": gb(g.get("AdapterRAM")), "driver": g.get("DriverVersion")} for g in gpus
                 if not re.search(r"basic|remote|virtual|parsec|displaylink", g.get("Name") or "", re.I)],
        "discos": [{"nombre": d.get("FriendlyName"), "tipo": "NVMe" if str(d.get("BusType")) == "NVMe" else (d.get("MediaType") if d.get("MediaType") in ("SSD", "HDD") else "—"),
                    "gb": round(float(d.get("Size") or 0) / 1e9), "salud": d.get("HealthStatus")} for d in discos],
        "so": {"nombre": re.sub(r"^Microsoft\s+", "", so.get("Caption") or ""), "version": so.get("Version"), "arq": so.get("OSArchitecture")},
        "mac": mac_principal(),
    }
    return hw


def hardware_linux():
    def leer(p):
        try:
            return open(p).read().strip()
        except Exception:
            return None
    d = "/sys/class/dmi/id/"
    return {"equipo": {"fabricante": limpio(leer(d + "sys_vendor")), "modelo": limpio(leer(d + "product_name")), "serie": limpio(leer(d + "product_serial"))},
            "placa": {"fabricante": limpio(leer(d + "board_vendor")), "modelo": limpio(leer(d + "board_name")), "version": limpio(leer(d + "board_version")), "serie": None},
            "bios": {"fabricante": limpio(leer(d + "bios_vendor")), "version": limpio(leer(d + "bios_version")), "fecha": leer(d + "bios_date")},
            "cpu": {"nombre": next((l.split(":", 1)[1].strip() for l in (leer("/proc/cpuinfo") or "").splitlines() if l.lower().startswith("model name")), None) or platform.processor() or None,
                    "nucleos": psutil.cpu_count(logical=False), "hilos": psutil.cpu_count(), "mhz_max": None},
            "ram": {"total_gb": gb(psutil.virtual_memory().total), "modulos": []}, "gpus": [], "discos": [],
            "so": {"nombre": platform.system(), "version": platform.release(), "arq": platform.machine()}, "mac": mac_principal()}


def inventario(hw, gpu_nv):
    """Resumen para rellenar la ficha de la estación con datos reales."""
    tipos = sorted({d["tipo"] for d in hw["discos"] if d["tipo"] in ("SSD", "HDD", "NVMe")})
    gpus = [g["nombre"] for g in hw["gpus"] if g.get("nombre")]
    if gpu_nv and gpu_nv.get("nombre") and gpu_nv["nombre"] not in gpus:
        gpus.insert(0, gpu_nv["nombre"])
    so = hw["so"]
    return {"marca": hw["equipo"]["fabricante"], "modelo": hw["equipo"]["modelo"], "numero_serie": hw["equipo"]["serie"],
            "cpu_modelo": hw["cpu"]["nombre"], "cpu_nucleos": hw["cpu"]["nucleos"],
            "ram_gb": int(round(hw["ram"]["total_gb"])) if hw["ram"]["total_gb"] else None,
            "disco_tipo": " + ".join(tipos) or None, "disco_gb": sum(d["gb"] for d in hw["discos"]) or None,
            "gpu": " / ".join(gpus) or None, "so": (f"{so['nombre']} {so['version'] or ''}").strip() or None, "mac": hw.get("mac")}


# ------------------------------------------------------------------ rendimiento en vivo
_nv = {"t": 0, "v": None}
_net = {"t": None, "b": None}
_io = {"t": None, "b": None}
_top = {"t": 0, "cpu": [], "ram": []}
_temp = {"t": 0, "v": None}
_nv_exe = shutil.which("nvidia-smi") or next((p for p in (r"C:\Windows\System32\nvidia-smi.exe", r"C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe") if os.path.exists(p)), None)


def gpu_nvidia():
    if not _nv_exe:
        return None
    if time.time() - _nv["t"] < 3:
        return _nv["v"]
    _nv["t"] = time.time()
    try:
        out = subprocess.run([_nv_exe, "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw",
                              "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=5, **SIN_VENTANA).stdout.strip().splitlines()[0]
        n, u, mu, mt, t, p = [x.strip() for x in out.split(",")]
        num = lambda v: None if v in ("", "[N/A]", "N/A") else float(v)
        _nv["v"] = {"nombre": n, "pct": num(u), "vram_usada_mb": num(mu), "vram_total_mb": num(mt), "temp": num(t), "watts": num(p)}
    except Exception:
        _nv["v"] = None
    return _nv["v"]


def temperatura_cpu():
    """Linux/macOS: sensores de psutil. Windows: sensor ACPI (suele requerir ejecutar como administrador; si no, queda sin dato)."""
    try:
        v = [x.current for l in psutil.sensors_temperatures().values() for x in l if x.current]
        if v:
            return round(max(v), 1)
    except Exception:
        pass
    if ES_WIN and time.time() - _temp["t"] > 30:
        _temp["t"] = time.time()
        try:
            s = "(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature | ForEach-Object { [math]::Round($_.CurrentTemperature/10-273.15,1) } | Measure-Object -Maximum).Maximum"
            o = subprocess.run(["powershell", "-NoProfile", "-Command", s], capture_output=True, text=True, timeout=10, **SIN_VENTANA).stdout.strip()
            _temp["v"] = float(o.replace(",", ".")) if o and 0 < float(o.replace(",", ".")) < 120 else None
        except Exception:
            _temp["v"] = None
    return _temp["v"] if ES_WIN else None


def procesos_top():
    if time.time() - _top["t"] < 6:
        return _top
    _top["t"] = time.time()
    n = psutil.cpu_count() or 1
    filas = []
    for p in psutil.process_iter(["name", "memory_info"]):
        try:
            filas.append((p.info["name"] or "?", p.cpu_percent(None) / n, (p.info["memory_info"].rss if p.info["memory_info"] else 0) / 1048576))
        except Exception:
            pass
    _top["cpu"] = [{"nombre": a, "cpu": round(b, 1), "ram_mb": round(c)} for a, b, c in sorted(filas, key=lambda x: -x[1])[:5]]
    _top["ram"] = [{"nombre": a, "cpu": round(b, 1), "ram_mb": round(c)} for a, b, c in sorted(filas, key=lambda x: -x[2])[:5]]
    return _top


def tasa(estado, actual):
    """Bytes por segundo entre dos lecturas de un contador."""
    ahora = time.time()
    r = None
    if estado["t"] is not None and ahora > estado["t"]:
        dt = ahora - estado["t"]
        r = [max(0, (a - b) / dt) for a, b in zip(actual, estado["b"])]
    estado["t"], estado["b"] = ahora, actual
    return r


def rendimiento():
    nucleos = psutil.cpu_percent(interval=None, percpu=True)
    vm, sw = psutil.virtual_memory(), psutil.swap_memory()
    try:
        f = psutil.cpu_freq()
        mhz = round(f.current) if f else None
    except Exception:
        mhz = None
    discos = []
    for p in psutil.disk_partitions(all=False):
        if "cdrom" in p.opts or not p.fstype:
            continue
        try:
            u = psutil.disk_usage(p.mountpoint)
            discos.append({"punto": p.mountpoint, "pct": u.percent, "usado_gb": gb(u.used), "total_gb": gb(u.total)})
        except Exception:
            pass
    io = psutil.disk_io_counters()
    tio = tasa(_io, [io.read_bytes, io.write_bytes]) if io else None
    nt = psutil.net_io_counters()
    tnet = tasa(_net, [nt.bytes_sent, nt.bytes_recv])
    try:
        mbps = max([s.speed for s in psutil.net_if_stats().values() if s.isup and s.speed], default=None)
    except Exception:
        mbps = None
    top = procesos_top()
    return {
        "t": time.time(), "version_agente": VERSION,
        "cpu": {"pct": round(sum(nucleos) / len(nucleos), 1) if nucleos else 0, "nucleos": [round(x) for x in nucleos], "mhz": mhz,
                "procesos": len(psutil.pids()), "temp": temperatura_cpu()},
        "ram": {"pct": vm.percent, "usado_gb": gb(vm.total - vm.available), "total_gb": gb(vm.total), "disp_gb": gb(vm.available), "swap_pct": sw.percent},
        "discos": discos,
        "disco_io": {"lee_bps": tio[0] if tio else 0, "escribe_bps": tio[1] if tio else 0},
        "red": {"sube_bps": tnet[0] if tnet else 0, "baja_bps": tnet[1] if tnet else 0, "mbps": mbps},
        "gpu": gpu_nvidia(),
        "uptime_s": int(time.time() - psutil.boot_time()),
        "top_cpu": top["cpu"], "top_ram": top["ram"],
    }


# ------------------------------------------------------------------ comunicación con el servidor
def ip_local():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect((SERVIDOR.split("//")[-1].split(":")[0].split("/")[0] or "8.8.8.8", 80))
        ip = s.getsockname()[0]; s.close()
        return ip
    except Exception:
        return None


CATEGORIAS = {"Keyboard": "teclado", "Mouse": "mouse", "AudioEndpoint": "audio", "Camera": "camara", "Image": "camara", "Monitor": "monitor", "Printer": "impresora"}
_disp = {"t": 0, "v": []}


def dispositivos():
    """Periféricos conectados (teclado, mouse, audio, cámara, monitor…). Se vuelve a leer cada 60 s."""
    if time.time() - _disp["t"] < 60:
        return _disp["v"]
    _disp["t"] = time.time()
    vistos = {}
    try:
        if ES_WIN:
            s = ("Get-PnpDevice -PresentOnly -Class Keyboard,Mouse,AudioEndpoint,Camera,Image,Monitor,Printer | "
                 "Select-Object InstanceId,FriendlyName,Class | ConvertTo-Json -Compress")
            cod = base64.b64encode(s.encode("utf-16-le")).decode()
            out = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-EncodedCommand", cod], capture_output=True, timeout=30,
                                 **SIN_VENTANA).stdout.decode("utf-8", "replace").strip()
            for d in lista(json.loads(out) if out else []):
                nombre = (d.get("FriendlyName") or "").strip()
                if nombre and d.get("InstanceId"):
                    vistos[d["InstanceId"][:120]] = {"id": d["InstanceId"][:120], "nombre": nombre[:120], "categoria": CATEGORIAS.get(d.get("Class"), "otro")}
        else:
            out = subprocess.run(["lsusb"], capture_output=True, text=True, timeout=15).stdout
            for l in out.splitlines():
                m = re.match(r"Bus \d+ Device \d+: ID (\S+) (.*)", l)
                if m and "root hub" not in m.group(2).lower():
                    vistos["usb:" + m.group(1)] = {"id": "usb:" + m.group(1), "nombre": m.group(2).strip()[:120], "categoria": "otro"}
    except Exception:
        return _disp["v"]          # si falla la lectura se conserva la lista anterior (no se reportan desconexiones falsas)
    _disp["v"] = list(vistos.values())
    return _disp["v"]


_salud = {"t": 0, "v": None}


def salud_disco():
    """100 = Healthy, 60 = Warning, 20 = Unhealthy (estado real que informa Windows)."""
    if not ES_WIN:
        return None
    if time.time() - _salud["t"] > 600:
        _salud["t"] = time.time()
        try:
            o = subprocess.run(["powershell", "-NoProfile", "-Command", "(Get-PhysicalDisk | Select-Object -ExpandProperty HealthStatus) -join ','"],
                               capture_output=True, text=True, timeout=20, **SIN_VENTANA).stdout.strip().split(",")
            pts = [{"Healthy": 100, "Warning": 60, "Unhealthy": 20}.get(x.strip()) for x in o if x.strip()]
            _salud["v"] = min(p for p in pts if p is not None) if any(p is not None for p in pts) else None
        except Exception:
            _salud["v"] = None
    return _salud["v"]


_hw = {"v": None, "r": None}


def campos_hardware():
    h = _hw["v"]
    if not h:
        return {}
    inv = inventario(h, None)
    return {k: v for k, v in {"cpu_modelo": inv["cpu_modelo"], "cpu_nucleos": inv["cpu_nucleos"], "ram_gb": inv["ram_gb"], "disco_gb": inv["disco_gb"],
                              "disco_tipo": inv["disco_tipo"], "marca": inv["marca"], "modelo": inv["modelo"], "numero_serie": inv["numero_serie"],
                              "gpu": (inv["gpu"] or (_nv["v"] or {}).get("nombre"))}.items() if v is not None}


def latido(r):
    """Contrato de /api/agent/latido: ip, mac, so, agente_version, metricas{}, hardware{}, dispositivos[]."""
    disco = next((d["pct"] for d in r["discos"] if d["punto"].upper().startswith("C")), r["discos"][0]["pct"] if r["discos"] else None)
    hw = _hw["v"] or {}
    so = hw.get("so") or {}
    cuerpo = {
        "agente_version": VERSION, "ip": ip_local(), "mac": hw.get("mac") or mac_principal(),
        "so": (f"{so.get('nombre') or platform.system()} {so.get('version') or platform.release()}").strip()[:80],
        "metricas": {"cpu_pct": r["cpu"]["pct"], "ram_pct": r["ram"]["pct"], "temp_c": r["cpu"]["temp"], "disco_usado_pct": disco,
                     "disco_salud_pct": salud_disco(), "uptime_h": round(r["uptime_s"] / 3600, 2)},
        "hardware": campos_hardware(),
        "dispositivos": dispositivos(),
    }
    resp = requests.post(API + "/latido", json=cuerpo, headers=H, timeout=15)
    if resp.status_code == 401:
        log("El servidor rechazó el token. Descarga de nuevo el agente desde «Sincronizar equipo» (cada descarga genera un token nuevo).")
        sys.exit(1)
    resp.raise_for_status()
    return resp.json()


def enviar_rendimiento(r, hw=None):
    cuerpo = {"rendimiento": r}
    if hw:
        cuerpo["hardware"] = hw
        cuerpo["inventario"] = inventario(hw, r.get("gpu"))
    return requests.post(API + "/rendimiento", json=cuerpo, headers=H, timeout=10).status_code


_aviso = None


def mostrar_aviso():
    global _aviso
    if _aviso and _aviso.poll() is None:
        return True
    try:
        _aviso = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--aviso", "el equipo de monitoreo", "supervisión de la estación"], **SIN_VENTANA)
        time.sleep(0.7)
        return _aviso.poll() is None
    except Exception:
        return False


def ocultar_aviso():
    global _aviso
    if _aviso and _aviso.poll() is None:
        _aviso.terminate()
    _aviso = None


def enviar_captura(aviso_visible):
    from PIL import ImageGrab
    img = ImageGrab.grab()
    img.thumbnail((1280, 720))
    b = io.BytesIO(); img.convert("RGB").save(b, "JPEG", quality=55)
    cab = dict(H, **{"Content-Type": "image/jpeg"})
    if aviso_visible:
        cab["X-Aviso-Visible"] = "1"
    try:
        return bool(requests.post(API + "/pantalla", data=b.getvalue(), headers=cab, timeout=15).json().get("continuar"))
    except Exception:
        return False


def leer_hardware():
    try:
        return hardware_windows() if ES_WIN else hardware_linux()
    except Exception as e:
        log("No se pudo leer el hardware:", e)
        return None


_estado = {}
_candado = None


def instancia_unica():
    """Evita dos agentes a la vez en la misma PC (por ejemplo, la tarea programada y un iniciar.bat abierto)."""
    import socket as _s
    c = _s.socket(_s.AF_INET, _s.SOCK_STREAM)
    try:
        c.bind(("127.0.0.1", 48653))
    except OSError:
        log("Ya hay otro agente de AlfaVía corriendo en esta computadora. Este se cierra.")
        sys.exit(0)
    return c


def bajar_prioridad():
    """Prioridad baja: el agente no debe notarse mientras la persona trabaja."""
    try:
        psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS if ES_WIN else 10)
    except Exception:
        pass


def ejecutar_comando(c):
    """Orden remota recibida del servidor. Por ahora solo 'apagar'. No es instantáneo: se avisa
    a quien usa la PC con el apagado nativo de Windows, que da tiempo para guardar su trabajo
    y permite cancelarlo desde esa misma PC (shutdown /a) durante la cuenta regresiva."""
    if not c or c.get("tipo") != "apagar":
        return
    log("El servidor pidió apagar esta PC. Se apagará en 2 minutos (cancelable en esta PC con 'shutdown /a').")
    if not ES_WIN:
        log("Apagado remoto no implementado en este sistema operativo.")
        return
    try:
        mensaje = "CCB: el equipo de soporte solicitó apagar esta PC. Guarda tu trabajo; se apagará en 2 minutos."
        subprocess.run(["shutdown", "/s", "/t", "120", "/c", mensaje], **SIN_VENTANA)
    except Exception as e:
        log("No se pudo enviar la orden de apagado:", e)


def listar_unidades():
    """Unidades de disco disponibles (no entra a ninguna: solo las nombra)."""
    if ES_WIN:
        try:
            import ctypes
            import string
            bits = ctypes.windll.kernel32.GetLogicalDrives()
            return [f"{l}:\\" for i, l in enumerate(string.ascii_uppercase) if bits & (1 << i)]
        except Exception:
            return []
    return ["/"]


def listar_ruta(ruta):
    """Inventario de una carpeta: solo nombre, tipo, tamaño y fecha. Nunca abre ni lee el contenido."""
    if not ruta:
        return {"items": [{"nombre": u, "tipo": "unidad", "tamano": None, "modificado": None} for u in listar_unidades()]}
    try:
        items = []
        with os.scandir(ruta) as it:
            for entrada in it:
                try:
                    es_carpeta = entrada.is_dir(follow_symlinks=False)
                    st = entrada.stat(follow_symlinks=False)
                    items.append({
                        "nombre": entrada.name,
                        "tipo": "carpeta" if es_carpeta else "archivo",
                        "tamano": None if es_carpeta else int(st.st_size),
                        "modificado": time.strftime("%Y-%m-%d %H:%M", time.localtime(st.st_mtime)),
                    })
                except Exception:
                    continue
                if len(items) >= 2000:
                    break
        items.sort(key=lambda x: (x["tipo"] != "carpeta", x["nombre"].lower()))
        return {"items": items}
    except Exception as e:
        return {"error": f"No se pudo leer esa ruta: {e}"}


def enviar_listado(ruta):
    try:
        resultado = listar_ruta(ruta)
        requests.post(f"{API}/listado", headers=H, json={"ruta": ruta, **resultado}, timeout=20)
    except Exception as e:
        log("No se pudo enviar el listado de archivos:", e)


def main():
    global LATIDO_SEG
    _candado = instancia_unica()
    log(f"AlfaVía agente {VERSION} → {API}")
    bajar_prioridad()
    psutil.cpu_percent(interval=None, percpu=True)          # la primera lectura siempre es 0: se descarta
    procesos_top()
    time.sleep(1)
    log("Leyendo el hardware de esta computadora…")
    _hw["v"] = leer_hardware()
    _hw["r"] = time.time()
    ult_latido = 0.0
    viendo, sin_ruta, aviso_ok, ult_cuadro = False, 0.0, False, 0.0
    while True:
        t = time.time()
        try:
            r = rendimiento()
            if t - ult_latido >= (8 if viendo else LATIDO_SEG):
                resp = latido(r)
                ult_latido = t
                if _estado.get("sin_red") or not _estado.get("conectado"):
                    log("Conectado con el servidor.")
                _estado["sin_red"], _estado["conectado"] = False, True
                if resp.get("intervalo"):
                    LATIDO_SEG = max(10, min(60, int(resp["intervalo"])))
                p = resp.get("pantalla") or {}
                viendo = bool(p.get("activa"))
                if viendo:
                    aviso_ok = mostrar_aviso() if p.get("aviso_visible", True) else True
                else:
                    ocultar_aviso()
                if t - _hw["r"] >= 3600:
                    _hw["v"], _hw["r"] = leer_hardware() or _hw["v"], t
                ejecutar_comando(resp.get("comando"))
                listado = resp.get("listado")
                if listado:
                    enviar_listado(listado.get("ruta", ""))
            if viendo and aviso_ok and t - ult_cuadro >= 1.5:
                ult_cuadro = t
                if not enviar_captura(True):
                    viendo = False
                    ocultar_aviso()
            if t >= sin_ruta:
                enviar_hw = _hw["v"] if (_hw["v"] and not _hw.get("enviado")) else None
                estado = enviar_rendimiento(r, enviar_hw)
                if enviar_hw and estado == 200:
                    _hw["enviado"] = t
                if _hw.get("enviado") and t - _hw["enviado"] >= 3600:
                    _hw["enviado"] = None
                if estado == 404:
                    log("El servidor aún no tiene el módulo de rendimiento en vivo. Se reintenta en 60 s.")
                    sin_ruta = t + 60
        except requests.RequestException as e:
            if not _estado.get("sin_red"):
                log("Sin conexión con el servidor:", e)
            _estado["sin_red"] = True
            time.sleep(5)
        except SystemExit:
            raise
        except Exception as e:
            log("Error:", e)
        time.sleep(max(0.2, VIVO_SEG - (time.time() - t)))


if __name__ == "__main__":
    main()
