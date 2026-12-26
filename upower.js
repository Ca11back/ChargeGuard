import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const SERVICE = 'org.freedesktop.UPower';
const ROOT = '/org/freedesktop/UPower';
const DEVICE = SERVICE + '.Device';
const PROPERTIES = 'org.freedesktop.DBus.Properties';

// UPower uses flags for properties, but untranslated strings for methods.
const strategies = new Map([
    [4, 'Trickle'], [8, 'Fast'], [16, 'Standard'], [32, 'Adaptive'],
    [64, 'Custom'], [128, 'Long Life'], [256, 'Bypass'],
]);

export function modeName(mode, _) {
    switch (mode) {
    case 'Trickle': return _('Trickle');
    case 'Fast': return _('Fast');
    case 'Standard': return _('Standard');
    case 'Adaptive': return _('Adaptive');
    case 'Custom': return _('Custom');
    case 'Long Life': return _('Long Life');
    case 'Bypass': return _('Bypass');
    default: return _('Unknown');
    }
}

export function statusText(status, _) {
    switch (status) {
    case 'loading': return _('Loading…');
    case 'offline': return _('UPower unavailable');
    case 'outdated': return _('Requires UPower 1.91.6 or later');
    case 'empty': return _('No battery detected');
    case 'multiple': return _('Multiple batteries support charging modes');
    case 'unsupported': return _('Charging modes unavailable');
    case 'denied': return _('Permission denied');
    case 'failed': return _('Could not confirm charging mode');
    case 'busy': return _('Switching…');
    default: return '';
    }
}

function isBattery(p) {
    return p.Type === 2 && p.IsPresent && p.PowerSupply;
}

export function batteryInfo(path, p, reported) {
    if (!isBattery(p))
        return null;
    const modes = [];
    for (const [flag, name] of strategies) {
        if ((p.ChargeStrategiesSupported & flag) && reported.includes(name))
            modes.push(name);
    }
    return {path, properties: p, modes, current: strategies.get(p.ChargeStrategy)};
}

export function selectBattery(batteries) {
    const supported = batteries.filter(b => b.modes.length);
    if (supported.length > 1)
        return {status: 'multiple'};
    if (supported.length === 1)
        return {status: 'ready', battery: supported[0]};
    if (!batteries.length)
        return {status: 'empty'};
    const status = batteries.some(b => 'ChargeStrategy' in b.properties)
        ? 'unsupported' : 'outdated';
    return {status, battery: batteries.length === 1 ? batteries[0] : null};
}

export class UPowerClient {
    constructor(onChange) {
        this._onChange = onChange;
        this._subscriptions = [];
        this._generation = 0;
        this._watch = Gio.bus_watch_name(Gio.BusType.SYSTEM, SERVICE,
            Gio.BusNameWatcherFlags.AUTO_START,
            (bus, name, owner) => this._connect(bus, owner),
            () => this._disconnect());
    }

    _connect(bus, owner) {
        this._bus = bus;
        this._owner = owner;
        this._cancel = new Gio.Cancellable();
        const subscribe = (iface, signal, path, arg, callback = () => this.refresh()) => {
            this._subscriptions.push(bus.signal_subscribe(owner, iface, signal,
                path, arg, Gio.DBusSignalFlags.NONE, callback));
        };
        subscribe(SERVICE, 'DeviceAdded', ROOT, null);
        subscribe(SERVICE, 'DeviceRemoved', ROOT, null);
        subscribe(PROPERTIES, 'PropertiesChanged', null, DEVICE,
            (_bus, _sender, path, _iface, _signal, params) => {
                const [, changed, invalidated] = params.deepUnpack();
                const keys = [...Object.keys(changed), ...invalidated];
                if (keys.some(key => ['Type', 'PowerSupply', 'IsPresent',
                    'ChargeStrategiesSupported', 'ChargeStrategy'].includes(key))) {
                    this.refresh();
                } else if (this._state?.battery?.path === path && !this._busy) {
                    if (invalidated.length) {
                        this.refresh();
                        return;
                    }
                    // Update telemetry locally without enumerating the bus on each sample.
                    Object.assign(this._state.battery.properties, params.recursiveUnpack()[1]);
                    this._onChange(this._state);
                }
            });
        this.refresh();
    }

    _disconnect() {
        this._generation++;
        this._cancel?.cancel();
        for (const id of this._subscriptions)
            this._bus.signal_unsubscribe(id);
        this._subscriptions = [];
        this._bus = null;
        this._state = null;
        this._busy = false;
        this._onChange?.({status: 'offline'});
    }

    _call(path, iface, method, args = null) {
        return new Promise((resolve, reject) => {
            this._bus.call(this._owner, path, iface, method, args, null,
                Gio.DBusCallFlags.NONE, 10000, this._cancel, (bus, result) => {
                    try {
                        resolve(bus.call_finish(result).recursiveUnpack()[0]);
                    } catch (error) {
                        reject(error);
                    }
                });
        });
    }

    async _read(path) {
        const p = await this._call(path, PROPERTIES, 'GetAll',
            new GLib.Variant('(s)', [DEVICE]));
        if (!isBattery(p))
            return null;
        const modes = p.ChargeStrategiesSupported
            ? await this._call(path, DEVICE, 'GetSupportedChargeStrategies') : [];
        return batteryInfo(path, p, modes);
    }

    async refresh() {
        if (!this._bus || this._busy)
            return;

        const generation = ++this._generation;
        try {
            const paths = await this._call(ROOT, SERVICE, 'EnumerateDevices');
            if (generation !== this._generation)
                return;
            const devices = await Promise.all(paths.map(path => this._read(path)));
            if (generation !== this._generation)
                return;
            this._state = selectBattery(devices.filter(Boolean));
            this._onChange(this._state);
        } catch (error) {
            if (generation !== this._generation)
                return;
            this._state = null;
            console.warn('ChargeGuard: ' + error.message);
            this._onChange({status: 'offline'});
        }
    }

    async setMode(path, mode) {
        const battery = this._state?.battery;
        if (this._busy || !battery || path !== battery.path ||
            !battery.modes.includes(mode) || mode === battery.current)
            return;

        this._busy = true;
        const generation = ++this._generation;
        this._onChange({status: 'busy', battery});
        try {
            await this._call(path, DEVICE, 'SetChargeStrategy',
                new GLib.Variant('(s)', [mode]));
            if (generation !== this._generation)
                return;
            const updated = await this._read(path);
            if (updated?.current !== mode)
                throw new Error('ChargeStrategy did not match the request');
        } catch (error) {
            if (generation !== this._generation)
                return;
            console.warn('ChargeGuard: ' + error.message);
            return /denied|not authorized|not allowed|permission/i.test(error.message)
                ? 'denied' : 'failed';
        } finally {
            if (generation === this._generation) {
                this._busy = false;
                await this.refresh();
            }
        }
    }

    destroy() {
        this._onChange = null;
        Gio.bus_unwatch_name(this._watch);
        this._disconnect();
    }
}
