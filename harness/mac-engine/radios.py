#!/usr/bin/env python3
"""radios.py: a pretend Wi-Fi and Bluetooth, for a machine that has neither.

It answers on the system's message bus under the names of NetworkManager and
BlueZ, and does just enough of what they do to use the Wi-Fi and the Bluetooth
page like a person would. Nothing here reaches a real network.

The password of every network with a lock is "correct horse". There is one that
hides its name, "Attic". A new speaker pairs. A new keyboard refuses to.

    radios.py       needs to be the administrator, like the real ones
"""
import time

from gi.repository import Gio, GLib

PASSWORD = "correct horse"
NM = "org.freedesktop.NetworkManager"
ROOT = "/org/freedesktop/NetworkManager"
CARD = ROOT + "/Devices/1"
NOTHING = "/"
bus = Gio.bus_get_sync(Gio.BusType.SYSTEM)


def v(kind, value):
    return GLib.Variant(kind, value)


class Thing:
    """Something on the bus: a path, one interface, its properties and what it can do."""

    def __init__(self, path, face, words, does="", says=""):
        self.path, self.face, self.words = path, face, words
        xml = f'<node><interface name="{face}">'
        for line in filter(None, (part.strip() for part in does.split(";"))):
            name, takes, gives = (line.split(":") + ["", ""])[:3]
            xml += f'<method name="{name}">'
            xml += "".join(f'<arg type="{t}" direction="in"/>' for t in takes.split())
            xml += "".join(f'<arg type="{t}" direction="out"/>' for t in gives.split())
            xml += "</method>"
        for line in filter(None, (part.strip() for part in says.split(";"))):
            name, types = line.split(":")
            xml += f'<signal name="{name}">' + "".join(f'<arg type="{t}"/>' for t in types.split()) + "</signal>"
        for name, value in words.items():
            xml += f'<property name="{name}" type="{value.get_type_string()}" access="readwrite"/>'
        info = Gio.DBusNodeInfo.new_for_xml(xml + "</interface></node>").interfaces[0]
        self.number = bus.register_object(path, info, self.asked, self.read, self.write)

    def asked(self, _bus, _who, _path, _face, method, args, call):
        try:
            answer = getattr(self, method)(*args.unpack())
        except PermissionError as error:
            call.return_dbus_error(str(error), "This one refuses")
            return
        if answer != "later":
            call.return_value(answer)

    def read(self, _bus, _who, _path, _face, name):
        return self.words[name]

    def write(self, _bus, _who, _path, _face, name, value):
        self.wish(name, value)
        return True

    def wish(self, name, value):
        self.set(**{name: value})

    def set(self, **words):
        words = {name: value for name, value in words.items() if self.words.get(name) != value}
        self.words.update(words)
        if words:
            bus.emit_signal(None, self.path, "org.freedesktop.DBus.Properties", "PropertiesChanged",
                            v("(sa{sv}as)", (self.face, words, [])))

    def say(self, name, args=None):
        bus.emit_signal(None, self.path, self.face, name, args)

    def gone(self):
        bus.unregister_object(self.number)


# --- Wi-Fi ---------------------------------------------------------------------------
class Point(Thing):
    count = 0

    def __init__(self, name, strength, lock):
        Point.count += 1
        self.name, self.lock = name, lock
        # 0x188: WPA2 with a password, the way most people have it at home.
        super().__init__(f"{ROOT}/AccessPoint/{Point.count}", NM + ".AccessPoint", {
            "Ssid": v("ay", name.encode()), "Strength": v("y", strength), "Mode": v("u", 2),
            "Flags": v("u", 1 if lock else 0), "WpaFlags": v("u", 0), "RsnFlags": v("u", 0x188 if lock else 0),
            "HwAddress": v("s", f"02:00:00:00:00:{Point.count:02X}"), "Frequency": v("u", 5180), "MaxBitrate": v("u", 540000)})


class Saved(Thing):
    count = 0

    def __init__(self, name, lock, password):
        Saved.count += 1
        self.name, self.lock, self.password = name, lock, password
        super().__init__(f"{ROOT}/Settings/{Saved.count}", NM + ".Settings.Connection", {"Unsaved": v("b", False)},
                         "GetSettings::a{sa{sv}}; GetSecrets:s:a{sa{sv}}; Update:a{sa{sv}}; ClearSecrets; Delete",
                         "Updated:; Removed:")
        saved.append(self)
        card.known()

    def GetSettings(self):
        words = {"connection": {"id": v("s", self.name), "uuid": v("s", f"0000-{self.path[-1]}"), "type": v("s", "802-11-wireless")},
                 "802-11-wireless": {"ssid": v("ay", self.name.encode()), "mode": v("s", "infrastructure")}}
        if self.lock:
            words["802-11-wireless-security"] = {"key-mgmt": v("s", "wpa-psk")}
        return v("(a{sa{sv}})", (words,))

    def GetSecrets(self, _part):
        return v("(a{sa{sv}})", ({},))

    def Update(self, words):
        self.password = words.get("802-11-wireless-security", {}).get("psk", self.password)
        self.say("Updated")

    def ClearSecrets(self):
        self.password = ""

    def Delete(self):
        print("forgotten:", self.name, flush=True)
        saved.remove(self)
        if card.active and card.active.saved is self:
            card.leave(38)
        self.say("Removed")
        card.known()
        self.gone()


class Active(Thing):
    count = 0

    def __init__(self, which):
        Active.count += 1
        self.saved = which
        super().__init__(f"{ROOT}/ActiveConnection/{Active.count}", NM + ".Connection.Active", {
            "Connection": v("o", which.path), "State": v("u", 1), "Id": v("s", which.name), "Type": v("s", "802-11-wireless"),
            "Uuid": v("s", f"0000-{which.path[-1]}"), "Devices": v("ao", [CARD]), "SpecificObject": v("o", NOTHING),
            "Default": v("b", False), "Default6": v("b", False), "Vpn": v("b", False)}, says="StateChanged:u u")

    def state(self, state, why):
        self.set(State=v("u", state))
        self.say("StateChanged", v("(uu)", (state, why)))


class Card(Thing):
    active = None

    def __init__(self):
        super().__init__(CARD, NM + ".Device", {
            "DeviceType": v("u", 2), "Interface": v("s", "wlan0"), "IpInterface": v("s", "wlan0"), "HwAddress": v("s", "02:00:00:00:00:00"),
            "Managed": v("b", True), "Autoconnect": v("b", True), "Real": v("b", True), "State": v("u", 30),
            "StateReason": v("(uu)", (30, 0)), "AvailableConnections": v("ao", []), "ActiveConnection": v("o", NOTHING),
            "InterfaceFlags": v("u", 3)}, "Disconnect", "StateChanged:u u u")

    def known(self):
        self.set(AvailableConnections=v("ao", [one.path for one in saved]))

    def step(self, state, why=0):
        old = self.words["State"].unpack()
        self.set(State=v("u", state), StateReason=v("(uu)", (state, why)))
        self.say("StateChanged", v("(uuu)", (state, old, why)))

    def leave(self, why):
        active, self.active = self.active, None
        if active:
            active.state(4, 3 if why != 39 else 2)
            self.step(30, why)
            self.set(ActiveConnection=v("o", NOTHING))
            GLib.timeout_add(300, active.gone)

    def join(self, which):
        print("trying:", which.name, flush=True)
        self.leave(60)
        self.active = active = Active(which)
        self.step(40)
        self.set(ActiveConnection=v("o", active.path))
        GLib.timeout_add(1500, self.arrive, active)
        return active

    def arrive(self, active):
        if active is not self.active:
            return
        name = active.saved.name
        if name != "Attic" and name not in [point.name for point in points]:
            why = 53
        elif active.saved.lock and active.saved.password != PASSWORD:
            why = 7
        else:
            print("connected:", name, flush=True)
            self.step(100)
            active.state(2, 1)
            return
        print("refused:", name, why, flush=True)
        self.step(120, why)
        self.leave(0)
        # What the real one does: back to a network that did work.
        GLib.timeout_add(1500, lambda: None if self.active or not saved else self.join(saved[0]) and None)

    def Disconnect(self):
        self.leave(39)


class Radio(Thing):
    def __init__(self):
        super().__init__(CARD, NM + ".Device.Wireless", {
            "AccessPoints": v("ao", [point.path for point in points]), "ActiveAccessPoint": v("o", NOTHING), "Mode": v("u", 2),
            "LastScan": v("x", 0), "WirelessCapabilities": v("u", 0x7ff), "HwAddress": v("s", "02:00:00:00:00:00")},
            "GetAllAccessPoints::ao; GetAccessPoints::ao; RequestScan:a{sv}", "AccessPointAdded:o; AccessPointRemoved:o")

    def GetAllAccessPoints(self):
        return v("(ao)", ([point.path for point in points],))

    GetAccessPoints = GetAllAccessPoints

    def RequestScan(self, _how):
        print("looking for networks", flush=True)
        self.set(LastScan=v("x", int(time.clock_gettime(time.CLOCK_BOOTTIME) * 1000)))


class Manager(Thing):
    def __init__(self):
        super().__init__(ROOT, NM, {
            "WirelessEnabled": v("b", True), "WirelessHardwareEnabled": v("b", True), "NetworkingEnabled": v("b", True),
            "Connectivity": v("u", 4), "ConnectivityCheckAvailable": v("b", True), "ConnectivityCheckEnabled": v("b", True),
            "Devices": v("ao", [CARD]), "AllDevices": v("ao", [CARD]), "ActiveConnections": v("ao", []), "State": v("u", 70),
            "Version": v("s", "1.56.0")},
            "GetAllDevices::ao; GetDevices::ao; CheckConnectivity::u; ActivateConnection:o o o:o;"
            "AddAndActivateConnection:a{sa{sv}} o o:o o", "DeviceAdded:o; DeviceRemoved:o")

    def GetAllDevices(self):
        return v("(ao)", ([CARD],))

    GetDevices = GetAllDevices

    def CheckConnectivity(self):
        return v("(u)", (4,))

    def ActivateConnection(self, path, _card, _point):
        return v("(o)", (card.join(next(one for one in saved if one.path == path)).path,))

    def AddAndActivateConnection(self, words, _card, where):
        point = next((point for point in points if point.path == where), None)
        security = words.get("802-11-wireless-security", {})
        name = point.name if point else bytes(words["802-11-wireless"]["ssid"]).decode()
        one = Saved(name, point.lock if point else bool(security), security.get("psk", ""))
        return v("(oo)", (one.path, card.join(one).path))

    def wish(self, name, value):
        self.set(**{name: value})
        if name == "WirelessEnabled":
            print("Wi-Fi is", "on" if value.unpack() else "off", flush=True)
            if not value.unpack():
                card.leave(39)


# --- Bluetooth ---------------------------------------------------------------------------
BLUEZ = "org.bluez"
HCI = "/org/bluez/hci0"


class Adapter(Thing):
    def __init__(self):
        super().__init__(HCI, BLUEZ + ".Adapter1", {
            "Address": v("s", "02:00:00:00:01:00"), "Name": v("s", "mac"), "Alias": v("s", "mac"), "Powered": v("b", True),
            "PowerState": v("s", "on"), "Discoverable": v("b", False), "DiscoverableTimeout": v("u", 180),
            "Discovering": v("b", False), "Pairable": v("b", True), "PairableTimeout": v("u", 0)},
            "StartDiscovery; StopDiscovery; RemoveDevice:o")

    def StartDiscovery(self):
        print("looking for devices", flush=True)
        self.set(Discovering=v("b", True))

    def StopDiscovery(self):
        print("no longer looking for devices", flush=True)
        self.set(Discovering=v("b", False))

    def RemoveDevice(self, path):
        one = devices.pop(path)
        print("forgotten:", one.name, flush=True)
        bus.emit_signal(None, "/", "org.freedesktop.DBus.ObjectManager", "InterfacesRemoved",
                        v("(oas)", (path, [one.face, "org.bluez.Battery1"])))
        one.gone()


class Device(Thing):
    def __init__(self, name, icon, paired=False, connected=False, battery=None):
        self.name = name
        path = f"{HCI}/dev_02_00_00_00_02_{len(devices):02X}"
        words = {"Address": v("s", path[-17:].replace("_", ":")), "Alias": v("s", name or path[-17:]), "Icon": v("s", icon),
                 "Paired": v("b", paired), "Bonded": v("b", paired), "Connected": v("b", connected), "Trusted": v("b", paired),
                 "Blocked": v("b", False), "WakeAllowed": v("b", False), "Adapter": v("o", HCI)}
        if name:
            words["Name"] = v("s", name)
        super().__init__(path, BLUEZ + ".Device1", words, "Connect; Disconnect; Pair; CancelPairing")
        self.faces = {self.face: self.words}
        if battery is not None:
            self.faces["org.bluez.Battery1"] = {"Percentage": v("y", battery)}
            Thing(path, "org.bluez.Battery1", self.faces["org.bluez.Battery1"])
        devices[path] = self

    def asked(self, bus_, who, path, face, method, args, call):
        if method not in ("Connect", "Pair"):
            super().asked(bus_, who, path, face, method, args, call)
            return

        def answer():
            if self.name == "Keyboard K3":
                print("refused:", self.name, flush=True)
                call.return_dbus_error("org.bluez.Error.AuthenticationFailed", "Authentication Failed")
                return
            print("connected:" if method == "Connect" else "paired:", self.name, flush=True)
            if method == "Connect":
                self.set(Connected=v("b", True))
            else:
                self.set(Paired=v("b", True), Bonded=v("b", True))
            call.return_value(None)
        GLib.timeout_add(1000, answer)

    def Disconnect(self):
        self.set(Connected=v("b", False))

    def CancelPairing(self):
        pass


class All(Thing):
    def __init__(self):
        super().__init__("/", "org.freedesktop.DBus.ObjectManager", {}, "GetManagedObjects::a{oa{sa{sv}}}",
                         "InterfacesAdded:o a{sa{sv}}; InterfacesRemoved:o as")

    def GetManagedObjects(self):
        return v("(a{oa{sa{sv}}})", ({HCI: {adapter.face: adapter.words}, **{one.path: one.faces for one in devices.values()}},))


saved = []
points = [Point("Neighbor 5G", 35, True), Point("Studio", 95, True), Point("Kitchen", 85, True), Point("Upstairs", 70, True),
          Point("Guest", 50, False)]
card = Card()
radio = Radio()
manager = Manager()
card.join(Saved("Studio", True, PASSWORD))

devices = {}
adapter = Adapter()
Device("Mouse", "input-mouse", paired=True)
Device("Headphones", "audio-headphones", paired=True, connected=True, battery=80)
Device("Living room speaker", "audio-card")
Device("Keyboard K3", "input-keyboard")
Device("", "")
everything = All()

for name in (NM, BLUEZ):
    Gio.bus_own_name_on_connection(bus, name, Gio.BusNameOwnerFlags.NONE, None, lambda *_: print("no such name", flush=True))
print("ready", flush=True)
GLib.MainLoop().run()
