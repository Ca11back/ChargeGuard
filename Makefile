UUID := chargeguard@github.com
BUNDLE := dist/$(UUID).shell-extension.zip

.PHONY: pack test
pack: test
	mkdir -p dist
	gnome-extensions pack --force --podir=po --gettext-domain=chargeguard \
		--extra-source=upower.js --extra-source=LICENSE --out-dir=dist .
	unzip -tq $(BUNDLE)
	for f in extension.js metadata.json prefs.js upower.js LICENSE locale/zh_CN/LC_MESSAGES/chargeguard.mo; do \
		unzip -Z1 $(BUNDLE) | grep -Fx "$$f" || exit 1; done

test:
	@for file in extension.js prefs.js upower.js; do node --input-type=module --check < "$$file" || exit 1; done
	msgfmt --check -o /dev/null po/zh_CN.po
	xgettext -L JavaScript -k_ --from-code=UTF-8 -o - extension.js upower.js prefs.js | msgcmp po/zh_CN.po -
	dbus-run-session -- sh -c 'GIO_USE_VFS=local DBUS_SYSTEM_BUS_ADDRESS="$$DBUS_SESSION_BUS_ADDRESS" gjs -m tests/upower.js'
