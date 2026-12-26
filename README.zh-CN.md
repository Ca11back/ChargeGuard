# ChargeGuard 充电守护

[English](README.md) · 简体中文

在 GNOME 快速设置中选择电池充电模式。磁贴显示当前模式和电池功率。打开**电池详情**可以查看电量、状态、健康度、循环次数和容量。

![快速设置中的充电模式菜单](docs/assets/chargeguard-menu-zh.png)

## 使用条件

- GNOME Shell 50 或 51
- UPower 1.91.6 或更高版本，并提供充电策略接口
- Linux 驱动能识别笔记本固件的充电模式

菜单只列出 UPower 报告且扩展能识别的模式。例如部分 ThinkBook 支持快速充电、标准充电和电池养护。具体充电行为由固件决定。扩展不设置充电百分比阈值，也不调整系统性能模式。若多块电池都支持切换，扩展会关闭切换功能，避免误操作。

## 安装

从 [GitHub Releases](https://github.com/Ca11back/ChargeGuard/releases) 下载 **1.0.0 或更高版本**的 `chargeguard@github.com.shell-extension.zip`，也可以按文末说明自行打包。在 ZIP 所在目录中用当前桌面用户运行以下命令。

```sh
gnome-extensions install --force ./chargeguard@github.com.shell-extension.zip
```

注销并重新登录，加载新代码，然后启用扩展。

```sh
gnome-extensions enable chargeguard@github.com
gnome-extensions info chargeguard@github.com
```

**Arch Linux 用户从 0.x 升级时**，若安装过旧版 AUR 包，请在安装新版前停止旧服务并移除旧包。只移除实际安装的包。扩展 UUID 保持不变。

```sh
sudo systemctl stop chargeguardd.service
sudo pacman -R gnome-shell-extension-chargeguard chargeguard
```

1.0 版移除了命令行工具、特权服务和 AUR 打包脚本。扩展直接通过系统 D-Bus 调用 UPower，由 UPower 处理授权。ChargeGuard 不再运行单独的后台服务，也不在登录时写入充电模式。

## 检查支持情况

用 `upower -e` 找到电池对象路径，替换示例中的路径。以下命令只读取支持的充电模式。

```sh
busctl --system call org.freedesktop.UPower \
  /org/freedesktop/UPower/devices/battery_BAT1 \
  org.freedesktop.UPower.Device GetSupportedChargeStrategies
```

列表为空说明没有可选模式。若找不到该方法，请用 `upower --version` 检查正在运行的 UPower 版本。功率来自 UPower 采样，切换后可能延迟更新。

![电池详情](docs/assets/chargeguard-details-zh.png)

## 构建和测试

安装 GJS、GNOME Shell 工具、GNU Make、Node.js、D-Bus、gettext 和 unzip 后，运行 `make pack`。它会检查语法、翻译，在独立的模拟 D-Bus 上运行测试，并将 ZIP 输出到 `dist/`。只测试可运行 `make test`。两条命令都不会改变充电模式。
