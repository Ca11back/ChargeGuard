import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';

import {UPowerClient, modeName, statusText} from './upower.js';

const ICON = 'battery-good-symbolic';

export default class ChargeGuard extends Extension {
    enable() {
        this._indicator = new QuickSettings.SystemIndicator();
        const tile = new QuickSettings.QuickMenuToggle({
            title: _('ChargeGuard'),
            iconName: ICON,
            toggleMode: false,
        });
        this._tile = tile;
        tile.connect('clicked', () => tile.menu.open());
        this._choices = new PopupMenu.PopupMenuSection();
        tile.menu.addMenuItem(this._choices);
        tile.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const details = tile.menu.addAction(_('Battery details'), () => this.openPreferences());
        details.visible = Main.sessionMode.allowSettings;
        this._indicator.quickSettingsItems.push(tile);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
        this._render({status: 'loading'});
        this._client = new UPowerClient(state => this._render(state));
        tile.menu.connect('open-state-changed', (menu, open) => {
            if (open)
                this._client?.refresh();
        });
    }

    _render({status, battery}) {
        const ready = status === 'ready';
        const label = ready ? modeName(battery.current, _) : statusText(status, _);
        const rate = battery?.properties.EnergyRate;
        this._tile.title = ready ? label : _('ChargeGuard');
        this._tile.subtitle = ready && Number.isFinite(rate) && rate >= 0
            ? rate.toLocaleString(undefined, {maximumFractionDigits: 1}) + ' W'
            : ready ? null : label;
        this._tile.menu.setHeader(ICON, _('ChargeGuard'), label);

        // Keep the activating menu item alive until its signal has returned.
        this._choices.sensitive = ready;
        if (status === 'busy')
            return;
        const key = JSON.stringify([battery?.path, battery?.current, battery?.modes]);
        if (key === this._key)
            return;
        this._key = key;
        this._choices.removeAll();
        for (const mode of battery?.modes ?? []) {
            const item = new PopupMenu.PopupMenuItem(modeName(mode, _));
            const active = mode === battery.current;
            item.setOrnament(active ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            item.sensitive = ready && !active;
            item.connect('activate', () => this._switch(battery.path, mode));
            this._choices.addMenuItem(item);
        }
    }

    async _switch(path, mode) {
        const client = this._client;
        const error = await client.setMode(path, mode);
        if (error && client === this._client)
            Main.notifyError(_('ChargeGuard'), statusText(error, _));
    }

    disable() {
        this._client.destroy();
        this._client = null;
        this._tile.destroy();
        this._indicator.destroy();
        this._tile = this._indicator = this._choices = this._key = null;
    }
}
