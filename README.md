# Linux 下用 openconnect 连接 Array SSL VPN（以同济大学为例）

在 Linux 上通过 `openconnect` 连接基于 **Array Networks AG 网关**的校园 VPN。
教程以**同济大学**（`vpn.tongji.cn`，统一身份认证）为例完整走通，并给出**适用于任何 Array 网关**的通用方法。

实测环境：Ubuntu 24.04（Linux 7.x）+ openconnect + vpnc-script，**已稳定使用**。

---

## 目录

1. [背景与原理](#1-背景与原理)
2. [安装依赖](#2-安装依赖)
3. [通用方法：连接任何 Array 网关](#3-通用方法连接任何-array-网关)
4. [同济特例：统一身份认证（两步 cookie 法）](#4-同济特例统一身份认证两步-cookie-法)
5. [一键脚本与 bashrc 函数](#5-一键脚本与-bashrc-函数)
6. [证书校验（--servercert）](#6-证书校验servercert)
7. [与 Clash / 代理客户端共存](#7-与-clash--代理客户端共存)
8. [常见问题](#8-常见问题)
9. [安全提醒](#9-安全提醒)

---

## 1. 背景与原理

- **网关**：Array Networks AG 系列 SSL VPN（`openconnect` 的 `--protocol=array` 支持它）。
- **同济现状**：网关登录已迁移到**统一身份认证**（学号 + 密码），不能再用 openconnect 自带的用户名/密码直连方式——需要先向网关的登录接口 POST 认证，拿到 `ANsession` cookie，再把它喂给 openconnect（两步）。
- **连接形态**：VPN 建立后是**全隧道**（服务器下发 `0.0.0.0/0`，所有流量走 `tun0`），分配学校公网 IP（同济为 `111.187.x.x`），并下发校园 DNS（同济 `202.120.190.208/108`）。
- **用途**：访问内网站点、以学校 IP 身份访问图书馆订阅的文献数据库等。

---

## 2. 安装依赖

```bash
# Debian / Ubuntu
sudo apt install openconnect vpnc-scripts curl

# Arch
sudo pacman -S openconnect vpnc-script
```

> `vpnc-script` 用于建立隧道后配置路由与 DNS。路径通常在 `/usr/share/vpnc-scripts/vpnc-script`（Debian）或 `/etc/vpnc/vpnc-script`（Arch）。

---

## 3. 通用方法：连接任何 Array 网关

如果网关没有接入统一身份认证（或你只想快速测通），`openconnect` 原生支持 Array 协议交互式登录：

```bash
sudo openconnect --protocol=array vpn.你的学校.edu.cn
# 按提示输入用户名、密码即可
```

参数速查：

| 参数 | 作用 |
|---|---|
| `--protocol=array` | 指定 Array AG 协议 |
| `--no-dtls` | 禁用 DTLS/UDP 隧道（部分老网关 DTLSv1.0 过旧，跳过更稳） |
| `--no-system-trust --servercert pin-sha256:...` | 信任自签名证书（见 [第 6 节](#6-证书校验servercert)） |
| `-C "cookie名=cookie值"` | 携带网关下发的 Cookie 连接（统一认证网关必需） |
| `--script /usr/share/vpnc-scripts/vpnc-script` | 指定隧道配置脚本 |

---

## 4. 同济特例：统一身份认证（两步 cookie 法）

### 4.1 为什么直接输密码不行

向 `POST /prx/000/http/localhost/login` 提交 `uname/pwd`，无论密码对错都返回 `301` 跳转到门户下载页——**网关不验证密码**，要求统一身份认证。

### 4.2 认证流程（curl 复现）

```bash
UA="Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0"
CJAR=$(mktemp)

# ① 建立会话（拿 ANsession 会话 cookie）
curl -sk -A "$UA" -c "$CJAR" "https://vpn.tongji.cn/" -o /dev/null

# ② 访问登录页建立会话（关键！直接 POST /login 会被 301）
curl -sk -A "$UA" -b "$CJAR" -c "$CJAR" \
  "https://vpn.tongji.cn/prx/000/http/localhost/login/index.html" -o /dev/null

# ③ POST 认证（uname/pwd/hardwareid，无 method 字段）
curl -sk -A "$UA" -b "$CJAR" -c "$CJAR" -X POST \
  --data-urlencode "uname=你的学号" --data-urlencode "pwd=你的密码" \
  --data "hardwareid=" "https://vpn.tongji.cn/prx/000/http/localhost/login" -o /dev/null

# ④ 从 cookie 文件里提取 ANsession cookie（形如 tongji+834fd62d_xxxx）
AN=$(grep -oP "\tANsession[^\t]*\t\K.*" "$CJAR" | head -1)
echo "$AN"
```

认证成功后 cookie 文件里会出现：

```
.vpn.tongji.cn	TRUE	/	TRUE	0	ANsession5301755367574550	tongji+834fd62d_xxxx
```

### 4.3 用 cookie 连接

```bash
sudo openconnect --protocol=array --no-system-trust \
  --servercert "pin-sha256:XI/hJd23LuwFDTJZV3AKG5mo9y4dBLR4xKnHGcPD70A=" \
  -C "ANsession5301755367574550=$AN" --no-dtls vpn.tongji.cn \
  --script /usr/share/vpnc-scripts/vpnc-script
```

**成功标志**：

```
Connected to 202.120.189.34:443
Got HTTP response: HTTP/1.1 201 OK
Configured as 111.187.x.x, with SSL connected and DTLS disabled
Found DNS server 202.120.190.208 / 202.120.190.108
```

> 日志中的 `Server certificate verify failed: signer not found` 是**正常的**——网关证书自签名，配合 `--no-system-trust --servercert pin-sha256:...` 固定指纹校验即可。

---

## 5. 一键脚本与 bashrc 函数

仓库附带 [`tjvpn.sh`](./tjvpn.sh)（已脱敏，账号密码从环境变量读取）。

```bash
# 配置账号密码（写入 ~/.tongji-vpn.conf）
cat > ~/.tongji-vpn.conf <<'EOF'
TONGJI_USER=你的学号
TONGJI_PASS=你的密码
EOF
chmod 600 ~/.tongji-vpn.conf

# 连接（连上后保持前台运行，Ctrl+C 断开）
bash tjvpn.sh
```

也可以把函数写进 `~/.bashrc`（内容见 [`tjvpn.sh`](./tjvpn.sh) 里的函数版），这样**打开终端直接输 `tongjivpn` 就能连**：

```bash
# ~/.bashrc 末尾追加
tongjivpn() {
  # ...与 tjvpn.sh 相同逻辑，注意 curl 加 --noproxy "*"（见第 8 节）...
}
```

> 认证阶段的 `curl` 必须加 `--noproxy "*"`，否则会被终端的 `http_proxy`（Clash 等）劫持导致认证失败。

---

## 6. 证书校验（--servercert）

网关证书自签名，需要固定指纹跳过校验。获取指纹的两种方式：

**方式一**：直接连一次，openconnect 会打印服务器指纹：

```bash
sudo openconnect --protocol=array vpn.tongji.cn
# 输出示例: Server certificate verify failed: signer not found
#          certificate pin: sha256/XI/hJd23LuwFDTJZV3AKG5mo9y4dBLR4xKnHGcPD70A=
```

**方式二**：用 openssl 提取：

```bash
echo | openssl s_client -connect vpn.tongji.cn:443 2>/dev/null | \
  openssl x509 -pubkey -noout | openssl pkey -pubin -outform der | \
  openssl dgst -sha256 -binary | openssl enc -base64
```

把得到的值填进 `--servercert pin-sha256:<值>`。**每个网关的值不同**，请自行获取，不要照抄同济的值。

---

## 7. 与 Clash / 代理客户端共存

> 结论：**不用关 Clash**。把校园网/内网/文献库流量直连（DIRECT），其余照旧走机场代理。

### 7.1 冲突根因（两层）

1. **规则层**：代理客户端规则链兜底通常是 `MATCH,代理`，而规则里没有校园网直连规则 → 内网流量被送进海外节点出网 → 打不开内网。
2. **DNS 层**：代理客户端用公网 DNS 解析校园域名，得到的是**出口 IP**（VPN 隧道内不通）；只有**校园 DNS** 解析出的内网地址才通。**只加直连规则不够，必须同时解决解析。**

同济实测（`nic.tongji.edu.cn`）：

| 解析来源 | 结果 | 访问结果 |
|---|---|---|
| 公网 DNS (223.5.5.5) | `202.120.189.175` | 隧道内超时 |
| 校园 DNS (202.120.190.208) | `192.168.80.60` | 200，0.1s |

### 7.2 Clash Verge Rev 的配置（全局扩展脚本）

用**扩展脚本**（不是 merge 模板）最稳——纯 JS 改配置对象，任何版本都执行。仓库附带 [`clash-verge-script.js`](./clash-verge-script.js)。

在 Clash Verge Rev → 订阅 → 全局扩展脚本（Script.js）里填入该文件内容，功能：

- 把"校园网/教育网 + 常用国内服务 + 学术文献库"直连规则**插到规则列表最前**；
- 把 `+.tongji.edu.cn` 加入 `fake-ip-filter`（直连域名拿真实 IP）；
- 给校园域名指定解析器：先公网 DoH 兜底，再校园 DNS（`202.120.190.208/108`）。

保存后**完全退出重启 Clash Verge** 生效。配合本 VPN，文献数据库（Springer/Elsevier/Nature/IEEE/Web of Science 等）经 VPN 出口识别为学校 IP，可正常机构授权下载。

> ⚠️ 坑：Clash Verge Rev 2.5.2 的 merge 模板里写 `prepend-rules` **不生效**（会被原样写进最终配置被忽略），本教程统一用脚本实现。

---

## 8. 常见问题

| 症状 | 原因与解决 |
|---|---|
| 连上后终端"卡住不动" | **正常**。openconnect 前台运行保持隧道，Ctrl+C 断开。 |
| `ERROR: 认证失败，请检查账号密码` | 多半是终端有 `http_proxy` 代理变量，curl 走了 Clash → 加 `--noproxy "*"` 直连网关。 |
| 开着 Clash 打不开内网 | 见第 7 节：加直连规则 + 校园 DNS 解析。 |
| 断开 VPN | 终端 Ctrl+C；或 `sudo pkill openconnect`。 |
| 断开时日志 | `GET https://vpn.tongji.cn/prx/000/http/localhost/logout` → `Logout successful.`（自动注销）。 |
| 验证是否连上 | `ip addr show tun0`（应有 `111.187.x.x/32`）；`ip route`（默认路由走 tun0）。 |

---

## 9. 安全提醒

- **不要把真实账号密码提交到任何公开仓库**。本仓库脚本已脱敏（从 `~/.tongji-vpn.conf` 读取，文件权限 `600`）。
- 公钥/证书指纹是公开信息，可放心提交。
- 校内资源请遵守学校网络使用规定。

---

## 参考

- [openconnect 文档](https://www.infradead.org/openconnect/manual.html)（`--protocol=array`）
- [Array Networks SSL VPN](https://www.arraynetworks.com/)
- 同济大学信息化办公室（VPN 说明）
