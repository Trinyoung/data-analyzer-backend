/**
 * 初始化配置示例脚本
 *
 * 使用方法：
 * 1. 将你的curl命令复制到下面的 CURL_COMMAND 变量中
 * 2. 运行: npm run build && node dist/meituan-sync/init-config.example.js
 *
 * 或者直接通过API接口初始化：
 * curl -X POST http://localhost:3000/meituan-sync/config \
 *   -H "Content-Type: application/json" \
 *   -d '{"curlCommand": "你的curl命令"}'
 */

// 将你的curl命令粘贴到这里
const CURL_COMMAND = `curl 'https://waimaie.meituan.com/gw/api/unified/r/order/list/page/history?region_id=1000320500&region_version=1739423915&yodaReady=h5&csecplatform=4&csecversion=4.1.1&mtgsig=%7B%22a1%22%3A%221.2%22%2C%22a2%22%3A1767239976108%2C%22a3%22%3A%223223v99w63w45uzwzuy76u50422013zx804u588zy24979580ww99v81%22%2C%22a5%22%3A%227Nber8dQHlHMx3lG5F0WNCkbZQ4lUK8JQnERtqia9u7gT3%2BOcaQMlNLTtZJMyr%2BLue%2FEtGkZsAygXgmBFwfARKL93W%3D%3D%22%2C%22a6%22%3A%22hs1.6aC6fvDQ7nmFCW4498H8U%2FjFCA29L5VbRAddjAbTGZ1C76dDAXy4qeV8DKb9nMXWI8pCg6GYS9Bna8aXDbySiBvywzUTtpbjc%2B5sy0WXWdHmYLoHRbs3Bb77tdapWc41n%22%2C%22a8%22%3A%22326c8d5601c7faae7f8494f841ab9205%22%2C%22a9%22%3A%224.1.1%2C7%2C9%22%2C%22a10%22%3A%22be%22%2C%22x0%22%3A4%2C%22d1%22%3A%22a3c9ca6dca5e16ba333781676997dcc0%22%7D' \
  -H 'Accept: application/json, text/plain, */*' \
  -H 'Accept-Language: zh-CN' \
  -H 'Connection: keep-alive' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -H $'Cookie: _lxsdk_cuid=195f411ba64c8-0755f13c86ae99-47104a5c-144000-195f411ba64c8; device_uuid=!d59432c7-2aa3-4162-bfe3-656a5a80a52a; uuid_update=true; pushToken=0j9Rz7LnZMUelR3FjritL73oUIFK6NV7BpEWorqxAMZ8*; _lxsdk=!d59432c7-2aa3-4162-bfe3-656a5a80a52a; acctId=223619379; token=0pWeg9vHXbocBi7UlZ0kuDQ-1ohq9_MmBuFVE8DwwJiQ*; brandId=-1; wmPoiId=26595393; city_id=320500; isChain=0; existBrandPoi=true; ignore_set_router_proxy=false; region_id=1000320500; region_version=1739423915; newCategory=false; bsid=P7JDrNjuuJ3EyDGp5Ok3CpoTJojdUDjJ42fErduzk39TRx7GWB7UdfCYRG1mK5GXz_fcZXdgGfbtfTLeVVFcAg; city_location_id=320500; location_id=320583; cityId=310100; provinceId=310000; scIndex=0; set_info_single=%7B%22regionIdForSingle%22%3A%221000320500%22%2C%22regionVersionForSingle%22%3A1739423915%7D; set_info=%7B%22wmPoiId%22%3A%2226595393%22%2C%22region_id%22%3A%221000320500%22%2C%22region_version%22%3A1739423915%7D; com.sankuai.banmafe.business.order_random=_26.2025; WEBDFPID=3223v99w63w45uzwzuy76u50422013zx804u588zy24979580ww99v81-1767258554043-1757042167035GIEYEWIfd79fef3d01d5e9aadc18ccd4d0c95074622; utm_source_rg=AM%25o6i2y2y%25533; isOfflineSelfOpen=0; setPrivacyTime=1_20251231; shopCategory=food; wpush_server_url=wss://wpush.meituan.com; logan_session_token=d7xczhn9mlqdf8c4eoz4; _lxsdk_s=19b77a3ad3d-dc8-3b6-e1c%7C%7C51' \
  -H 'Origin: https://waimaie.meituan.com' \
  -H 'Referer: https://waimaie.meituan.com/new_fe/orderbusiness' \
  -H 'Sec-Fetch-Dest: empty' \
  -H 'Sec-Fetch-Mode: cors' \
  -H 'Sec-Fetch-Site: same-origin' \
  -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) waimaie_client_v5/5.0.10 Chrome/108.0.5359.215 Electron/22.3.1 Safari/537.36 nw/5.0.10 MeituanWaimai/5.0.10' \
  -H 'sec-ch-ua: "Not?A_Brand";v="8", "Chromium";v="108"' \
  -H 'sec-ch-ua-mobile: ?0' \
  -H 'sec-ch-ua-platform: "Windows"' \
  --data-raw 'tag=allOrder&pageParam=%7B%22pageSize%22%3A10%2C%22pageNum%22%3A1%2C%22sort%22%3A0%2C%22nextLabel%22%3A%22%22%2C%22lastLabel%22%3A%22%22%2C%22direction%22%3A0%7D&extParam=%7B%22phfRollback%22%3A0%2C%22searchTag%22%3A-1%7D&startDate=2026-01-01&endDate=2026-01-01' \
  --compressed`;

// 注意：这是一个示例文件，实际使用时请通过API接口初始化配置
// POST http://localhost:3000/meituan-sync/config

export { CURL_COMMAND };
