# 接口调试指南

本文档介绍如何调试 NestJS 后端接口的多种方法。

## 方法一：VS Code 调试器（推荐）

### 1. 使用 VS Code 调试配置

项目已配置好 VS Code 调试配置（`.vscode/launch.json`），可以直接使用：

1. **启动调试**：

   - 按 `F5` 或点击左侧调试面板的"运行和调试"
   - 选择 "Debug NestJS" 配置
   - 应用会自动启动并进入调试模式

2. **设置断点**：

   - 在代码行号左侧点击，设置红色断点
   - 当请求到达该行时，程序会暂停
   - 可以查看变量值、调用栈等

3. **调试功能**：
   - **继续 (F5)**：继续执行到下一个断点
   - **单步跳过 (F10)**：执行当前行，不进入函数内部
   - **单步进入 (F11)**：进入函数内部
   - **单步跳出 (Shift+F11)**：跳出当前函数
   - **重启 (Ctrl+Shift+F5)**：重启调试会话
   - **停止 (Shift+F5)**：停止调试

### 2. 调试示例

在 `src/store/store.controller.ts` 中设置断点：

```typescript
@Get('metrics/by-date')
async getStoreMetricsByDate(
  @Query('storeId') storeId: string,
  @Query('startDate') startDate: string,
  @Query('endDate') endDate: string,
) {
  // 在这里设置断点，可以查看传入的参数
  const result = await this.storeService.getStoreMetricsByDateRange(
    storeId,
    startDate,
    endDate,
  );
  return result;
}
```

## 方法二：使用 Chrome DevTools

### 1. 启动调试模式

```bash
npm run start:debug
```

### 2. 连接 Chrome DevTools

1. 打开 Chrome 浏览器
2. 访问 `chrome://inspect`
3. 点击 "Open dedicated DevTools for Node"
4. 在 Sources 标签页中可以看到源代码
5. 可以设置断点、查看变量等

## 方法三：使用 Postman / Thunder Client 测试接口

### 1. 安装工具

- **Postman**：https://www.postman.com/downloads/
- **Thunder Client**：VS Code 扩展（推荐，直接在 VS Code 中使用）

### 2. 使用 Thunder Client（VS Code 扩展）

1. 在 VS Code 中安装 "Thunder Client" 扩展
2. 点击左侧 Thunder Client 图标
3. 创建新请求：
   - **Method**: GET
   - **URL**: `http://localhost:3000/store/metrics/by-date?storeId=STORE001&startDate=2025-11-01&endDate=2025-11-30`
   - 点击 "Send" 发送请求

### 3. 使用 Postman

1. 创建新请求
2. 设置请求方法和 URL
3. 添加查询参数或请求体
4. 发送请求并查看响应

### 4. 常用接口测试示例

#### 查询门店经营数据

```
GET http://localhost:3000/store/metrics/by-date?storeId=STORE001&startDate=2025-11-01&endDate=2025-11-30
```

#### 上传门店日度数据

```
POST http://localhost:3000/data-upload/store-metrics
Content-Type: multipart/form-data

file: [选择文件]
platform: 美团
storeId: STORE001
```

#### 上传配送商品明细

```
POST http://localhost:3000/data-upload/store-delivery-items
Content-Type: multipart/form-data

file: [选择文件]
storeId: STORE001
channel: 紫燕配送
```

#### 查询配送商品明细

```
GET http://localhost:3000/store/delivery-items?storeId=STORE001&startDate=2025-11-01&endDate=2025-11-30
```

## 方法四：使用日志调试

### 1. 在代码中添加日志

```typescript
import { Logger } from '@nestjs/common';

export class StoreService {
  private readonly logger = new Logger(StoreService.name);

  async getStoreMetricsByDateRange(...) {
    this.logger.log('开始查询门店经营数据');
    this.logger.debug('参数:', { storeId, startDate, endDate });

    // ... 业务逻辑

    this.logger.log(`查询完成，返回 ${result.length} 条数据`);
    return result;
  }
}
```

### 2. 查看日志输出

日志会在终端中显示，包括：

- **LOG**: 普通日志
- **DEBUG**: 调试信息
- **WARN**: 警告
- **ERROR**: 错误

## 方法五：使用 curl 命令测试

### 基本用法

```bash
# GET 请求
curl "http://localhost:3000/store/metrics/by-date?storeId=STORE001&startDate=2025-11-01&endDate=2025-11-30"

# POST 请求（上传文件）
curl -X POST \
  http://localhost:3000/data-upload/store-metrics \
  -F "file=@/path/to/file.xlsx" \
  -F "platform=美团" \
  -F "storeId=STORE001"
```

## 调试技巧

### 1. 查看请求参数

在 Controller 中添加日志：

```typescript
@Get('metrics/by-date')
async getStoreMetricsByDate(
  @Query('storeId') storeId: string,
  @Query('startDate') startDate: string,
  @Query('endDate') endDate: string,
) {
  console.log('请求参数:', { storeId, startDate, endDate });
  // ...
}
```

### 2. 查看数据库查询

在 Service 中添加日志：

```typescript
const items = await this.storeDailyMetricModel.aggregate(pipeline).exec();
console.log('查询结果数量:', items.length);
console.log('第一条数据:', items[0]);
```

### 3. 查看响应数据

在返回前添加日志：

```typescript
const result = await this.storeService.getStoreMetricsByDateRange(...);
console.log('返回结果:', JSON.stringify(result, null, 2));
return result;
```

### 4. 使用 MongoDB Compass 查看数据

1. 下载 MongoDB Compass：https://www.mongodb.com/try/download/compass
2. 连接到 MongoDB 数据库
3. 查看集合数据，验证数据是否正确

## 常见问题排查

### 1. 接口返回 404

- 检查路由是否正确
- 检查 Controller 是否已注册到 Module
- 检查应用是否已启动

### 2. 接口返回 500

- 查看终端错误日志
- 检查数据库连接
- 检查数据格式是否正确

### 3. 数据查询为空

- 检查数据库是否有数据
- 检查查询条件是否正确
- 检查日期格式是否匹配

### 4. 文件上传失败

- 检查文件格式是否正确
- 检查文件大小是否超限
- 检查 multipart/form-data 格式

## 推荐工作流程

1. **开发阶段**：使用 VS Code 调试器 + 断点调试
2. **接口测试**：使用 Thunder Client 或 Postman
3. **问题排查**：使用日志 + MongoDB Compass 查看数据
4. **性能分析**：使用 Chrome DevTools Performance 面板

## 快速开始

1. 启动应用：

   ```bash
   npm run start:dev
   ```

2. 在 VS Code 中按 `F5` 启动调试

3. 使用 Thunder Client 发送测试请求

4. 在代码中设置断点，查看变量值

祝你调试顺利！🚀
