// Run only inside the disposable D-Bus created by make test.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {UPowerClient, batteryInfo, selectBattery} from '../upower.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

const system = GLib.getenv('DBUS_SYSTEM_BUS_ADDRESS');
assert(system && system === GLib.getenv('DBUS_SESSION_BUS_ADDRESS') &&
    system.includes('/tmp/dbus-'), 'Run make test with a private bus');

const p = {Type: 2, PowerSupply: true, IsPresent: true};
const old = batteryInfo('/old', p, []);
const unsupported = batteryInfo('/none', {...p, ChargeStrategy: 0}, []);
const properties = {...p, ChargeStrategy: 128, ChargeStrategiesSupported: 152};
const modes = ['Fast', 'Standard', 'Long Life'];
const battery = batteryInfo('/battery', properties, [...modes, 'Custom', 'Unknown']);
assert(battery.current === 'Long Life' && battery.modes.join() === modes.join(), 'mode mapping');
assert(!batteryInfo('/ac', {...p, Type: 1}, modes), 'AC filtered');
assert(!batteryInfo('/mouse', {...p, PowerSupply: false}, modes), 'peripheral filtered');
assert(!batteryInfo('/absent', {...p, IsPresent: false}, modes), 'absent filtered');
assert(selectBattery([]).status === 'empty', 'no battery');
assert(selectBattery([old]).status === 'outdated', 'old UPower');
assert(selectBattery([unsupported]).status === 'unsupported', 'unsupported hardware');
assert(selectBattery([battery, unsupported]).battery === battery, 'only supported battery');
assert(selectBattery([battery, battery]).status === 'multiple', 'ambiguous target');

const bus = Gio.DBus.system;
const service = 'org.freedesktop.UPower';
const root = '/org/freedesktop/UPower';
const path = root + '/devices/battery_TEST';
let present = true;
let writes = 0;
const manager = Gio.DBusExportedObject.wrapJSObject(`
<node><interface name="org.freedesktop.UPower">
    <method name="EnumerateDevices"><arg type="ao" direction="out"/></method>
    <signal name="DeviceAdded"><arg type="o"/></signal>
    <signal name="DeviceRemoved"><arg type="o"/></signal>
</interface></node>`, {EnumerateDevices: () => present ? [path] : []});
const device = Gio.DBusExportedObject.wrapJSObject(`
<node><interface name="org.freedesktop.UPower.Device">
    <property type="u" name="Type" access="read"/>
    <property type="b" name="PowerSupply" access="read"/>
    <property type="b" name="IsPresent" access="read"/>
    <property type="u" name="ChargeStrategy" access="read"/>
    <property type="u" name="ChargeStrategiesSupported" access="read"/>
    <method name="GetSupportedChargeStrategies"><arg type="as" direction="out"/></method>
    <method name="SetChargeStrategy"><arg type="s" direction="in"/></method>
</interface></node>`, Object.assign(properties, {
    GetSupportedChargeStrategies: () => modes,
    SetChargeStrategy(mode) {
        writes++;
        // Simulate firmware accepting the method but ignoring Fast.
        if (mode === 'Standard')
            properties.ChargeStrategy = 16;
    },
}));
manager.export(bus, root);
device.export(bus, path);
const own = () => Gio.bus_own_name_on_connection(bus, service, Gio.BusNameOwnerFlags.NONE, null, null);
let owner = own();
let state;
const client = new UPowerClient(s => state = s);
async function waitFor(check) {
    for (let i = 0; i < 100; i++) {
        if (check())
            return;
        await new Promise(resolve => GLib.timeout_add(0, 20, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
    }
    throw new Error('Timed out in ' + JSON.stringify(state));
}

try {
    await waitFor(() => state?.status === 'ready');
    await client.setMode('/wrong', 'Fast');
    await client.setMode(path, 'Custom');
    await client.setMode(path, 'Long Life');
    assert(writes === 0, 'reject invalid, stale and redundant writes');
    const pending = client.setMode(path, 'Standard');
    await client.setMode(path, 'Fast');
    await pending;
    assert(writes === 1 && state.battery.current === 'Standard', 'serialize and confirm');
    assert(await client.setMode(path, 'Fast') === 'failed', 'verify readback');
    properties.ChargeStrategy = 128;
    device.emit_property_changed('ChargeStrategy', new GLib.Variant('u', 128));
    await waitFor(() => state.battery?.current === 'Long Life');
    present = false;
    manager.emit_signal('DeviceRemoved', new GLib.Variant('(o)', [path]));
    await waitFor(() => state.status === 'empty');
    present = true;
    manager.emit_signal('DeviceAdded', new GLib.Variant('(o)', [path]));
    await waitFor(() => state.status === 'ready');
    Gio.bus_unown_name(owner);
    await waitFor(() => state.status === 'offline');
    owner = own();
    await waitFor(() => state.status === 'ready');
    print('UPower tests passed');
} finally {
    client.destroy();
    Gio.bus_unown_name(owner);
    manager.unexport();
    device.unexport();
}
