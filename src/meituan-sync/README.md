# 美团订单同步服务

## 功能说明

该服务用于定时同步美团订单数据，支持以下功能：

1. **定时同步**：每天晚上10点自动同步当天的订单数据（开发环境每30秒执行一次）
2. **失败重试**：同步失败时自动重试5次
3. **失败任务管理**：失败的任务会保存到数据库，下次执行时自动重试
4. **配置更新**：支持通过API更新curl参数配置
5. **SSE通知**：通过Server-Sent Events向前端推送同步状态通知

## API 接口

### 1. 更新同步配置

**接口**：`POST /meituan-sync/config`

**请求体**：
```json
{
  "curlCommand": "curl 'https://waimaie.meituan.com/...' -H '...' --data-raw '...'",
  "name": "default"  // 可选，默认为 "default"
}
```

**响应**：
```json
{
  "success": true,
  "message": "配置更新成功",
  "data": {
    "id": "...",
    "name": "default",
    "url": "..."
  }
}
```

**说明**：
- 配置更新后，会立即执行所有失败的任务
- 如果配置不存在，会自动创建
- 如果配置已存在，会更新配置

### 2. 手动触发同步

**接口**：`POST /meituan-sync/sync`

**查询参数**：
- `date`（可选）：要同步的日期，格式：`YYYY-MM-DD`，默认为当天
- `configName`（可选）：配置名称，默认为 `default`

**响应**：
```json
{
  "success": true,
  "message": "日期 2026-01-01 的订单数据同步成功，共 10 条订单",
  "data": {
    "date": "2026-01-01",
    "orderCount": 10
  }
}
```

### 3. 获取失败任务列表

**接口**：`GET /meituan-sync/failed-tasks`

**查询参数**：
- `configName`（可选）：配置名称，默认为所有配置

**响应**：
```json
{
  "success": true,
  "data": [
    {
      "id": "...",
      "date": "2026-01-01",
      "errorMessage": "请求失败",
      "errorDetails": {...},
      "retryCount": 5,
      "lastRetryAt": "2026-01-01T10:00:00.000Z",
      "createdAt": "2026-01-01T09:00:00.000Z"
    }
  ]
}
```

### 4. 手动重试失败任务

**接口**：`POST /meituan-sync/retry-failed`

**查询参数**：
- `configName`（可选）：配置名称，默认为 `default`

**响应**：
```json
{
  "success": true,
  "message": "失败任务重试已启动"
}
```

### 5. SSE 通知流

**接口**：`GET /meituan-sync/notifications`

**说明**：这是一个 Server-Sent Events (SSE) 接口，用于实时接收同步任务的通知。

**前端使用示例**：
```javascript
const eventSource = new EventSource('http://localhost:3000/meituan-sync/notifications');

eventSource.onmessage = (event) => {
  const notification = JSON.parse(event.data);
  console.log('通知类型:', notification.type);
  console.log('消息:', notification.message);
  console.log('数据:', notification.data);
  console.log('时间:', notification.timestamp);
};

eventSource.onerror = (error) => {
  console.error('SSE连接错误:', error);
};
```

**通知类型**：
- `error`：错误通知（同步失败）
- `success`：成功通知（同步成功）
- `info`：信息通知（同步进行中）
- `warning`：警告通知

## 定时任务

### 执行时间
- **开发环境**：每30秒执行一次
- **生产环境**：每天晚上22:00执行

### 执行逻辑
1. 同步当天的订单数据
2. 重试所有失败的任务

## 数据模型

### SyncConfig（同步配置）
- `name`：配置名称
- `url`：API URL
- `method`：请求方法（GET/POST）
- `headers`：请求头
- `queryParams`：URL查询参数
- `bodyParams`：请求体参数
- `isActive`：是否启用

### FailedTask（失败任务）
- `configId`：配置ID
- `configName`：配置名称
- `date`：失败的日期
- `errorMessage`：错误消息
- `errorDetails`：错误详情
- `retryCount`：重试次数
- `isResolved`：是否已解决
- `lastRetryAt`：最后重试时间

### MeituanOrder（订单数据）
- `orderId`：订单ID（唯一）
- `orderDate`：订单日期
- `storeId`：门店ID
- `storeName`：门店名称
- `status`：订单状态
- `amount`：订单金额
- `actualAmount`：实付金额
- `orderData`：完整订单数据（JSON）
- `syncConfigId`：同步配置ID
- `syncedAt`：同步时间

## 使用流程

1. **首次配置**：
   ```bash
   curl -X POST http://localhost:3000/meituan-sync/config \
     -H "Content-Type: application/json" \
     -d '{
       "curlCommand": "curl 'https://waimaie.meituan.com/...' -H '...' --data-raw '...'"
     }'
   ```

2. **查看同步状态**：
   - 通过SSE接口实时接收通知
   - 或调用 `GET /meituan-sync/failed-tasks` 查看失败任务

3. **配置过期时**：
   - 前端发送新的curl命令到 `POST /meituan-sync/config`
   - 系统会自动重试所有失败的任务

4. **手动同步**：
   ```bash
   curl -X POST "http://localhost:3000/meituan-sync/sync?date=2026-01-01"
   ```

## 注意事项

1. **curl命令格式**：确保curl命令格式正确，包含完整的URL、headers和data
2. **日期格式**：所有日期参数使用 `YYYY-MM-DD` 格式
3. **重试机制**：失败任务最多重试5次，使用指数退避策略
4. **数据去重**：相同 `orderId` 的订单不会重复保存
5. **环境变量**：通过 `NODE_ENV` 环境变量控制定时任务频率

## 错误处理

- 如果同步失败，错误信息会保存到 `FailedTask` 集合
- 失败的任务会在下次定时任务执行时自动重试
- 配置更新后，会立即重试所有失败的任务
- 所有错误和成功信息都会通过SSE推送给前端
