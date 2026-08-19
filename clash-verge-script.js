// Clash Verge Rev 全局扩展脚本：让 Clash 与校园 VPN 共存
// 用法: Clash Verge Rev → 订阅 → 全局扩展脚本 (Script.js) → 填入本文件 → 完全退出重启 Clash Verge
//
// 作用:
//  1) 把"校园网/教育网 + 常用国内服务 + 学术文献库"直连规则插到规则列表最前面（优先级最高），
//     避免内网流量被兜底规则送进机场代理。
//  2) 让 mihomo 对 *.tongji.edu.cn / *.tongji.cn 用校园 DNS 解析——公网 DNS 给的出口 IP
//     （202.120.189.x）在 VPN 隧道内不通，只有校园 DNS 解析出的内网地址（192.168.80.x）才通，
//     所以解析与规则必须一起改。
//
// 其他学校: 修改 EDU_DOMAINS 为你的校园域名，并把 nameserver-policy 里的校园 DNS 换成你们学校的。

// 校园域名（同济）
const EDU_DOMAINS = ["tongji.edu.cn", "tongji.cn"];
// 校园 DNS（同济）
const CAMPUS_DNS = ["202.120.190.208", "202.120.190.108"];
// 公共 DNS 兜底（VPN 未连接时校园 DNS 不可达，靠它保证域名能解析、日常使用不受影响）
const PUBLIC_DNS = ["https://dns.alidns.com/dns-query", "223.5.5.5"];

function main(config, profileName) {
  // 一、直连规则（插到最前）
  const directRules = [
    // 校园网 / 教育网
    "DOMAIN-SUFFIX,tongji.edu.cn,DIRECT",
    "DOMAIN-SUFFIX,tongji.cn,DIRECT",
    "DOMAIN-SUFFIX,edu.cn,DIRECT",
    "DOMAIN-SUFFIX,ac.cn,DIRECT",
    "IP-CIDR,202.120.0.0/16,DIRECT,no-resolve",
    // 常用国内服务
    "DOMAIN-SUFFIX,qq.com,DIRECT",
    "DOMAIN-SUFFIX,tencent.com,DIRECT",
    "DOMAIN-SUFFIX,bilibili.com,DIRECT",
    "DOMAIN-SUFFIX,b23.tv,DIRECT",
    "DOMAIN-SUFFIX,hdslb.com,DIRECT",
    "DOMAIN-SUFFIX,163.com,DIRECT",
    "DOMAIN-SUFFIX,126.com,DIRECT",
    "DOMAIN-SUFFIX,126.net,DIRECT",
    "DOMAIN-SUFFIX,baidu.com,DIRECT",
    "DOMAIN-SUFFIX,baidupcs.com,DIRECT",
    "DOMAIN-SUFFIX,bcebos.com,DIRECT",
    "DOMAIN-SUFFIX,aliyun.com,DIRECT",
    "DOMAIN-SUFFIX,alicdn.com,DIRECT",
    "DOMAIN-SUFFIX,aliyuncs.com,DIRECT",
    "DOMAIN-SUFFIX,taobao.com,DIRECT",
    "DOMAIN-SUFFIX,tmall.com,DIRECT",
    "DOMAIN-SUFFIX,jd.com,DIRECT",
    "DOMAIN-SUFFIX,360buyimg.com,DIRECT",
    "DOMAIN-SUFFIX,weibo.com,DIRECT",
    "DOMAIN-SUFFIX,sina.com.cn,DIRECT",
    "DOMAIN-SUFFIX,sinaimg.cn,DIRECT",
    "DOMAIN-SUFFIX,zhihu.com,DIRECT",
    "DOMAIN-SUFFIX,douyin.com,DIRECT",
    "DOMAIN-SUFFIX,bytedance.com,DIRECT",
    "DOMAIN-SUFFIX,toutiao.com,DIRECT",
    "DOMAIN-SUFFIX,kuaishou.com,DIRECT",
    "DOMAIN-SUFFIX,meituan.com,DIRECT",
    "DOMAIN-SUFFIX,ele.me,DIRECT",
    "DOMAIN-SUFFIX,xiaomi.com,DIRECT",
    "DOMAIN-SUFFIX,mi.com,DIRECT",
    "DOMAIN-SUFFIX,miui.com,DIRECT",
    "DOMAIN-SUFFIX,huawei.com,DIRECT",
    "DOMAIN-SUFFIX,hicloud.com,DIRECT",
    "DOMAIN-SUFFIX,12306.cn,DIRECT",
    "DOMAIN-SUFFIX,gov.cn,DIRECT",
    "DOMAIN-SUFFIX,pinduoduo.com,DIRECT",
    "DOMAIN-SUFFIX,cnki.net,DIRECT",
    "DOMAIN-SUFFIX,wanfangdata.com.cn,DIRECT",
    // 系统更新 / 连通性检测
    "DOMAIN-SUFFIX,msftconnecttest.com,DIRECT",
    "DOMAIN-SUFFIX,msftncsi.com,DIRECT",
    "DOMAIN-SUFFIX,download.windowsupdate.com,DIRECT",
    "DOMAIN-SUFFIX,update.microsoft.com,DIRECT",
    "DOMAIN-SUFFIX,windowsupdate.com,DIRECT",
    // 学术文献库（经 VPN 出口识别为学校 IP，可机构授权下载）
    "DOMAIN-SUFFIX,springer.com,DIRECT",
    "DOMAIN-SUFFIX,springeropen.com,DIRECT",
    "DOMAIN-SUFFIX,elsevier.com,DIRECT",
    "DOMAIN-SUFFIX,sciencedirect.com,DIRECT",
    "DOMAIN-SUFFIX,nature.com,DIRECT",
    "DOMAIN-SUFFIX,optica.org,DIRECT",
    "DOMAIN-SUFFIX,osapublishing.org,DIRECT",
    "DOMAIN-SUFFIX,webofscience.com,DIRECT",
    "DOMAIN-SUFFIX,webofknowledge.com,DIRECT",
    "DOMAIN-SUFFIX,isiknowledge.com,DIRECT",
    "DOMAIN-SUFFIX,clarivate.com,DIRECT",
    "DOMAIN-SUFFIX,ieee.org,DIRECT",
    "DOMAIN-SUFFIX,acm.org,DIRECT",
    "DOMAIN-SUFFIX,wiley.com,DIRECT",
    "DOMAIN-SUFFIX,tandfonline.com,DIRECT",
    "DOMAIN-SUFFIX,taylorandfrancis.com,DIRECT",
    "DOMAIN-SUFFIX,sagepub.com,DIRECT",
    "DOMAIN-SUFFIX,oup.com,DIRECT",
    "DOMAIN-SUFFIX,cambridge.org,DIRECT",
    "DOMAIN-SUFFIX,mdpi.com,DIRECT",
    "DOMAIN-SUFFIX,acs.org,DIRECT",
    "DOMAIN-SUFFIX,iop.org,DIRECT",
    "DOMAIN-SUFFIX,aip.org,DIRECT",
    "DOMAIN-SUFFIX,aps.org,DIRECT",
    "DOMAIN-SUFFIX,cqvip.com,DIRECT",
  ];

  // 二、校园域名加入 fake-ip-filter，直连时 DNS 返回真实 IP 而非 fake-ip
  config.dns = config.dns || {};
  config.dns["fake-ip-filter"] = config.dns["fake-ip-filter"] || [];
  const filter = config.dns["fake-ip-filter"];
  for (const s of EDU_DOMAINS) {
    if (!filter.includes("+." + s)) filter.push("+." + s);
  }

  // 三、校园域名指定解析器：先公网 DoH 兜底，再校园 DNS
  config.dns["nameserver-policy"] = config.dns["nameserver-policy"] || {};
  for (const s of EDU_DOMAINS) {
    config.dns["nameserver-policy"]["+." + s] = PUBLIC_DNS.concat(CAMPUS_DNS);
  }

  // 四、规则去重后前置
  const seen = new Set(config.rules || []);
  const fresh = directRules.filter((r) => !seen.has(r));
  config.rules = fresh.concat(config.rules || []);

  return config;
}
