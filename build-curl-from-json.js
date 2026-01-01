// 临时脚本：从JSON构建完整的curl命令
const fs = require('fs');

const jsonData = JSON.parse(fs.readFileSync('meituan-api-request.json', 'utf8'));

// 构建mtgsig查询参数（URL编码的JSON）
const mtgsig = JSON.stringify(jsonData.queryParams.mtgsig);
const mtgsigEncoded = encodeURIComponent(mtgsig);

// 构建URL
const baseUrl = jsonData.url;
const queryParams = {
  ...jsonData.queryParams,
  mtgsig: mtgsigEncoded
};
const queryString = Object.entries(queryParams)
  .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
  .join('&');
const fullUrl = `${baseUrl}?${queryString}`;

// 构建curl命令
let curlCommand = `curl '${fullUrl}' \\\n`;

// 添加headers
Object.entries(jsonData.headers).forEach(([key, value]) => {
  if (key === 'Cookie') {
    // Cookie包含特殊字符，使用 $'...' 格式，需要转义
    // 将!转换为\u0021
    const escapedCookie = value.replace(/!/g, '\\u0021');
    curlCommand += `  -H $'${key}: ${escapedCookie}' \\\n`;
  } else {
    // 普通header，转义单引号
    const escapedValue = value.replace(/'/g, "'\\''");
    curlCommand += `  -H '${key}: ${escapedValue}' \\\n`;
  }
});

// 构建body参数
const bodyParams = {
  tag: jsonData.body.tag,
  pageParam: JSON.stringify(jsonData.body.pageParam),
  extParam: JSON.stringify(jsonData.body.extParam),
  startDate: jsonData.body.startDate,
  endDate: jsonData.body.endDate
};
const formData = Object.entries(bodyParams)
  .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
  .join('&');

curlCommand += `  --data-raw '${formData}' \\\n`;
curlCommand += `  --compressed`;

// 输出结果
const result = {
  curlCommand: curlCommand
};

console.log(JSON.stringify(result, null, 2));

// 保存到文件
fs.writeFileSync('meituan-curl-complete.json', JSON.stringify(result, null, 2));
