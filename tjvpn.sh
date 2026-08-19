#!/bin/bash
# 同济大学 VPN 一键连接 (openconnect + 统一身份认证)
# 适用: 同济 vpn.tongji.cn（Array AG 网关 + 统一身份认证）
#
# 用法:
#   脚本版:  bash tjvpn.sh            (连上后前台保持，Ctrl+C 断开)
#   函数版:  把下方 tongjivpn() 定义复制进 ~/.bashrc，新终端输入 tongjivpn
#
# 账号密码配置（二选一，避免明文入库）:
#   1) 写入 ~/.tongji-vpn.conf:
#        TONGJI_USER=你的学号
#        TONGJI_PASS=你的密码
#   2) 或 export TONGJI_USER=... TONGJI_PASS=...
#
# 其他 Array 网关: 改 GATEWAY / SERVERCERT（获取方法见 README 第 6 节）

GATEWAY="vpn.tongji.cn"
SERVERCERT="pin-sha256:XI/hJd23LuwFDTJZV3AKG5mo9y4dBLR4xKnHGcPD70A="

tongjivpn() {
  local USERNAME="${TONGJI_USER:-}" PASSWORD="${TONGJI_PASS:-}"
  local CJAR UA AN

  # 从 ~/.tongji-vpn.conf 读取账号密码
  if [ -f "$HOME/.tongji-vpn.conf" ]; then
    # shellcheck disable=SC1090
    . "$HOME/.tongji-vpn.conf"
    USERNAME="${TONGJI_USER:-$USERNAME}"
    PASSWORD="${TONGJI_PASS:-$PASSWORD}"
  fi

  if [ -z "$USERNAME" ] || [ -z "$PASSWORD" ]; then
    echo "ERROR: 请先设置账号密码: 写入 ~/.tongji-vpn.conf (TONGJI_USER/TONGJI_PASS)"
    return 1
  fi

  CJAR=$(mktemp)
  UA="Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0"

  echo "[1/3] 认证中..."
  # 注意: curl 必须 --noproxy "*" 直连网关——被终端 http_proxy (Clash) 劫持会认证失败
  curl -sk --noproxy "*" --max-time 20 -A "$UA" -c "$CJAR" "https://$GATEWAY/" -o /dev/null
  curl -sk --noproxy "*" --max-time 20 -A "$UA" -b "$CJAR" -c "$CJAR" "https://$GATEWAY/prx/000/http/localhost/login/index.html" -o /dev/null
  curl -sk --noproxy "*" --max-time 20 -A "$UA" -b "$CJAR" -c "$CJAR" \
    -X POST --data-urlencode "uname=$USERNAME" --data-urlencode "pwd=$PASSWORD" \
    --data "hardwareid=" "https://$GATEWAY/prx/000/http/localhost/login" -o /dev/null

  AN=$(grep -oP "\tANsession[^\t]*\t\K.*" "$CJAR" | head -1)
  rm -f "$CJAR"
  if [ -z "$AN" ]; then
    echo "ERROR: 认证失败，请检查账号密码 / 网络"
    return 1
  fi
  echo "认证成功"

  echo "[2/3] 建立隧道... (需要 root 密码)"
  sudo openconnect --protocol=array --no-system-trust --servercert "$SERVERCERT" \
    -C "ANsession5301755367574550=$AN" --no-dtls "$GATEWAY" \
    --script /usr/share/vpnc-scripts/vpnc-script

  echo "[3/3] VPN 已断开"
}

# 直接运行脚本时执行；被 source 时只定义函数
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  tongjivpn
fi
