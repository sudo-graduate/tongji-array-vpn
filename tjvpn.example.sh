# 同济大学 VPN 一键连接 (openconnect + 统一身份认证)
# 适用: 同济 vpn.tongji.cn（Array AG 网关 + 统一身份认证）
# 用法: bash tjvpn.sh；断开: Ctrl+C 或 sudo pkill openconnect

USERNAME="你的学号"
PASSWORD="你的密码"
GATEWAY="vpn.tongji.cn"
SERVERCERT="pin-sha256:XI/hJd23LuwFDTJZV3AKG5mo9y4dBLR4xKnHGcPD70A="
CJAR=$(mktemp)

UA="Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0"

echo "[1/3] 认证中..."

# Step 1: 建立会话并获取登录页
# 注意: curl 必须 --noproxy "*" 直连网关——被终端 http_proxy (Clash) 劫持会认证失败
curl -sk --noproxy "*" --max-time 20 -A "$UA" -c "$CJAR" "https://$GATEWAY/" -o /dev/null
curl -sk --noproxy "*" --max-time 20 -A "$UA" -b "$CJAR" -c "$CJAR" "https://$GATEWAY/prx/000/http/localhost/login/index.html" -o /dev/null

# Step 2: POST 认证，获取 ANsession cookie
curl -sk --noproxy "*" --max-time 20 -A "$UA" -b "$CJAR" -c "$CJAR" \
  -X POST --data-urlencode "uname=$USERNAME" --data-urlencode "pwd=$PASSWORD" \
  --data "hardwareid=" "https://$GATEWAY/prx/000/http/localhost/login" -o /dev/null

AN=$(grep -oP "\tANsession[^\t]*\t\K.*" "$CJAR" | head -1)
if [ -z "$AN" ]; then
  echo "ERROR: 认证失败，请检查账号密码"
  exit 1
fi
rm -f "$CJAR"
echo "认证成功"

echo "[2/3] 建立隧道... (需要 root 密码)"
sudo openconnect --protocol=array --no-system-trust --servercert "$SERVERCERT" \
  -C "ANsession5301755367574550=$AN" --no-dtls "$GATEWAY" \
  --script /usr/share/vpnc-scripts/vpnc-script

echo "[3/3] VPN 已断开"
