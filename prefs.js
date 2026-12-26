import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {UPowerClient, modeName, statusText} from './upower.js';

function stateName(state) {
    return [_('Unknown'), _('Charging'), _('Discharging'), _('Empty'),
        _('Fully charged'), _('Waiting to charge'), _('Waiting to discharge')][state] ?? _('Unknown');
}

function measure(value, unit, includeZero = false) {
    if (!Number.isFinite(value) || value < 0 || (!includeZero && value === 0))
        return '—';
    return value.toLocaleString(undefined, {maximumFractionDigits: 1}) + unit;
}

export default class ChargeGuardPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        window.set_default_size(480, 660);
        const page = new Adw.PreferencesPage({title: _('Battery details')});
        window.add(page);
        const summary = new Adw.PreferencesGroup();
        const health = new Adw.PreferencesGroup({title: _('Battery health')});
        page.add(summary);
        page.add(health);

        function row(group, title) {
            const item = new Adw.ActionRow({title});
            const label = new Gtk.Label({selectable: true, xalign: 1});
            item.add_suffix(label);
            group.add(item);
            return label;
        }

        const mode = row(summary, _('Charging mode'));
        mode.wrap = true;
        mode.width_chars = 16;
        mode.justify = Gtk.Justification.RIGHT;
        const level = row(summary, _('Charge level'));
        const state = row(summary, _('Status'));
        const rate = row(summary, _('Battery power'));
        const capacity = row(health, _('Health'));
        const cycles = row(health, _('Cycle count'));
        const full = row(health, _('Full capacity'));
        const design = row(health, _('Design capacity'));

        function render({battery, status}) {
            const p = battery?.properties;
            summary.title = [p?.Vendor, p?.Model].filter(Boolean).join(' ') || _('Battery');
            mode.label = status === 'ready' ? modeName(battery.current, _) : statusText(status, _);
            health.visible = !!p;
            level.label = measure(p?.Percentage, '%', true);
            state.label = stateName(p?.State);
            rate.label = measure(p?.EnergyRate, ' W', true);
            capacity.label = measure(p?.Capacity, '%');
            cycles.label = measure(p?.ChargeCycles, '', true);
            full.label = measure(p?.EnergyFull, ' Wh');
            design.label = measure(p?.EnergyFullDesign, ' Wh');
        }

        render({status: 'loading'});
        const client = new UPowerClient(render);
        window.connect('close-request', () => {
            client.destroy();
            return false;
        });
    }
}
