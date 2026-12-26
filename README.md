# ChargeGuard

English · [简体中文](README.zh-CN.md)

Choose a battery charging mode in GNOME Quick Settings. The tile shows the current mode and battery power reported by UPower. Open **Battery details** to see the charge level, status, health, cycle count and capacities.

![Quick Settings charging menu](docs/assets/chargeguard-gnome-quick-settings.png)

## Requirements

- GNOME Shell 50 or 51
- UPower 1.91.6 or newer with the charging strategy API
- A system battery with firmware modes exposed by its Linux driver

The extension only offers modes reported by UPower that it recognizes. For instance, a ThinkBook may offer **Fast**, **Standard** and **Long Life**. The firmware determines what each mode does. ChargeGuard does not set percentage thresholds or performance profiles. If multiple batteries support modes, switching is disabled to avoid changing the wrong battery.

## Install

Download `chargeguard@github.com.shell-extension.zip` from a [release](https://github.com/Ca11back/ChargeGuard/releases) **version 1.0.0 or later**, or build it below. Run as your desktop user from the directory containing the ZIP.

```sh
gnome-extensions install --force ./chargeguard@github.com.shell-extension.zip
```

Sign out and back in to load the new code. Then enable the extension.

```sh
gnome-extensions enable chargeguard@github.com
gnome-extensions info chargeguard@github.com
```

**Upgrading from 0.x on Arch Linux** — Remove the old service and both old packages before installation if installed. Omit any package you do not have. The extension UUID is unchanged.

```sh
sudo systemctl stop chargeguardd.service
sudo pacman -R gnome-shell-extension-chargeguard chargeguard
```

Version 1.0 no longer ships the CLI, privileged service or AUR recipes. GNOME talks directly to the system UPower service over D-Bus. UPower handles authorization. There is no ChargeGuard background service or startup policy.

## Check support

Run `upower -e` and use your battery's object path in place of the example below. This command is read-only.

```sh
busctl --system call org.freedesktop.UPower \
  /org/freedesktop/UPower/devices/battery_BAT1 \
  org.freedesktop.UPower.Device GetSupportedChargeStrategies
```

An empty list means there are no modes to select. If the method is missing, check the running UPower version with `upower --version`. Battery power is sampled and may lag behind a mode change.

![Battery details](docs/assets/chargeguard-battery-details.png)

## Build and test

With GJS, GNOME Shell tools, GNU Make, Node.js, D-Bus, gettext and unzip installed, run `make pack`. It checks syntax and translations, tests against a private mock D-Bus, and creates the ZIP in `dist/`. Run `make test` to skip packaging. Neither command changes charging settings.
