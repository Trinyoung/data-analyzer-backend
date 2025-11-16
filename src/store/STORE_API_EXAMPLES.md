# 门店管理 API 使用示例

## 1. 创建门店

**接口**: `POST /store`

**请求体**:
```json
{
  "storeName": "渝拌川重庆凉拌菜(湖滨花园店)",
  "address": "湖滨花园110-6号",
  "manager": "张店长",
  "storeCode": "STORE001",
  "province": "江苏省",
  "city": "苏州",
  "district": "昆山",
  "platformCodes": {
    "meituan": "26595393",
    "eleme": "527005321",
    "jd": "JD123456",
    "offline": "OFF001"
  },
  "remarks": "测试门店",
  "isActive": true
}
```

**响应示例**:
```json
{
  "_id": "65a1b2c3d4e5f6g7h8i9j0k1",
  "storeName": "渝拌川重庆凉拌菜(湖滨花园店)",
  "address": "湖滨花园110-6号",
  "manager": "张店长",
  "storeCode": "STORE001",
  "province": "江苏省",
  "city": "苏州",
  "district": "昆山",
  "platformCodes": {
    "meituan": "26595393",
    "eleme": "527005321",
    "jd": "JD123456",
    "offline": "OFF001"
  },
  "remarks": "测试门店",
  "isActive": true,
  "createdAt": "2025-11-15T10:00:00.000Z",
  "updatedAt": "2025-11-15T10:00:00.000Z"
}
```

## 2. 查询所有门店

**接口**: `GET /store`

**查询参数**:
- `storeName`: 门店名称（模糊搜索）
- `city`: 城市
- `isActive`: 是否启用（true/false）

**示例**:
```
GET /store?storeName=渝拌川&city=苏州&isActive=true
```

## 3. 根据ID查询门店

**接口**: `GET /store/id/:id`

**示例**:
```
GET /store/id/65a1b2c3d4e5f6g7h8i9j0k1
```

## 4. 根据门店编号查询门店

**接口**: `GET /store/code/:storeCode`

**示例**:
```
GET /store/code/STORE001
```

## 5. 根据平台编号查询门店

**接口**: `GET /store/platform/:platform/:platformCode`

**支持的平台**:
- `meituan`: 美团
- `eleme`: 饿了么
- `jd`: 京东
- `offline`: 线下

**示例**:
```
GET /store/platform/eleme/527005321
GET /store/platform/meituan/26595393
```

## 6. 更新门店

**接口**: `PATCH /store/:id`

**请求体**（所有字段都是可选的）:
```json
{
  "storeName": "新门店名称",
  "manager": "新店长",
  "platformCodes": {
    "meituan": "新的美团编号"
  }
}
```

**示例**:
```
PATCH /store/65a1b2c3d4e5f6g7h8i9j0k1
```

## 7. 删除门店（软删除）

**接口**: `DELETE /store/:id`

**说明**: 软删除，将门店的 `isActive` 设置为 `false`

**示例**:
```
DELETE /store/65a1b2c3d4e5f6g7h8i9j0k1
```

## 使用场景示例

### 场景1: 创建门店并关联多个平台编号

```bash
# 1. 创建门店
curl -X POST http://localhost:3000/store \
  -H "Content-Type: application/json" \
  -d '{
    "storeName": "渝拌川重庆凉拌菜(湖滨花园店)",
    "address": "湖滨花园110-6号",
    "storeCode": "STORE001",
    "city": "苏州",
    "platformCodes": {
      "meituan": "26595393",
      "eleme": "527005321"
    }
  }'

# 2. 根据饿了么编号查询门店
curl http://localhost:3000/store/platform/eleme/527005321

# 3. 根据美团编号查询门店
curl http://localhost:3000/store/platform/meituan/26595393
```

### 场景2: 更新门店的平台编号

```bash
# 添加京东平台编号
curl -X PATCH http://localhost:3000/store/65a1b2c3d4e5f6g7h8i9j0k1 \
  -H "Content-Type: application/json" \
  -d '{
    "platformCodes": {
      "jd": "JD123456"
    }
  }'
```

## 注意事项

1. **门店编号唯一性**: `storeCode` 必须唯一，创建和更新时会自动检查
2. **平台编号**: 同一个门店在不同平台可能有不同的编号，都存储在 `platformCodes` 对象中
3. **软删除**: 删除操作是软删除，只是将 `isActive` 设置为 `false`，数据不会真正删除
4. **查询方式**: 支持通过内部编号、平台编号等多种方式查询门店

