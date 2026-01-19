# 用户认证和用户管理 API 文档

## 概述

本系统提供了完整的用户注册、登录、认证和用户管理功能。

## 认证方式

使用 JWT (JSON Web Token) 进行身份认证。登录成功后，需要在请求头中携带 token：

```
Authorization: Bearer <your-token>
```

## API 接口

### 1. 用户注册

**POST** `/auth/register`

注册新用户（公开接口，无需认证）

**请求体：**
```json
{
  "username": "testuser",
  "password": "Test123456",
  "email": "test@example.com",
  "phone": "13800138000",
  "realName": "测试用户"
}
```

**字段说明：**
- `username` (必填): 用户名，至少3个字符，唯一
- `password` (必填): 密码，至少6个字符，必须包含大小写字母和数字
- `email` (可选): 邮箱，格式验证
- `phone` (可选): 手机号，格式验证（11位手机号）
- `realName` (可选): 真实姓名

**响应示例：**
```json
{
  "success": true,
  "message": "注册成功",
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "65a1b2c3d4e5f6g7h8i9j0k1",
      "username": "testuser",
      "email": "test@example.com",
      "phone": "13800138000",
      "realName": "测试用户",
      "role": "user"
    }
  }
}
```

---

### 2. 用户登录

**POST** `/auth/login`

用户登录（公开接口，无需认证）

**请求体：**
```json
{
  "username": "testuser",
  "password": "Test123456"
}
```

**字段说明：**
- `username`: 用户名、邮箱或手机号
- `password`: 密码

**响应示例：**
```json
{
  "success": true,
  "message": "登录成功",
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "65a1b2c3d4e5f6g7h8i9j0k1",
      "username": "testuser",
      "email": "test@example.com",
      "phone": "13800138000",
      "realName": "测试用户",
      "role": "user"
    }
  }
}
```

---

### 3. 用户退出登录

**POST** `/auth/logout`

用户退出登录（需要认证）

**请求头：**
```
Authorization: Bearer <your-token>
```

**响应示例：**
```json
{
  "success": true,
  "message": "退出登录成功"
}
```

**说明：**
- 退出登录后，客户端应该删除本地存储的 token
- 由于 JWT 是无状态的，服务端无法主动使 token 失效
- Token 会在其有效期（7天）后自动过期
- 如果需要立即使 token 失效，可以考虑实现 token 黑名单机制

---

### 4. 获取当前用户信息

**GET** `/user/profile`

获取当前登录用户的信息（需要认证）

**请求头：**
```
Authorization: Bearer <your-token>
```

**响应示例：**
```json
{
  "success": true,
  "data": {
    "_id": "65a1b2c3d4e5f6g7h8i9j0k1",
    "username": "testuser",
    "email": "test@example.com",
    "phone": "13800138000",
    "realName": "测试用户",
    "role": "user",
    "isActive": true,
    "lastLoginAt": "2026-01-05T10:30:00.000Z",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-05T10:30:00.000Z"
  }
}
```

---

### 5. 更新当前用户信息

**PUT** `/user/profile`

更新当前登录用户的信息（需要认证）

**请求头：**
```
Authorization: Bearer <your-token>
```

**请求体：**
```json
{
  "email": "newemail@example.com",
  "phone": "13900139000",
  "realName": "新姓名"
}
```

**字段说明：**
- 所有字段都是可选的
- 普通用户不能修改 `role` 和 `isActive` 字段（仅管理员可以）

**响应示例：**
```json
{
  "success": true,
  "message": "用户信息更新成功",
  "data": {
    "_id": "65a1b2c3d4e5f6g7h8i9j0k1",
    "username": "testuser",
    "email": "newemail@example.com",
    "phone": "13900139000",
    "realName": "新姓名",
    "role": "user",
    "isActive": true
  }
}
```

---

### 6. 修改密码

**POST** `/user/change-password`

修改当前用户的密码（需要认证）

**请求头：**
```
Authorization: Bearer <your-token>
```

**请求体：**
```json
{
  "oldPassword": "OldPass123",
  "newPassword": "NewPass123"
}
```

**字段说明：**
- `oldPassword`: 旧密码
- `newPassword`: 新密码，至少6个字符，必须包含大小写字母和数字

**响应示例：**
```json
{
  "success": true,
  "message": "密码修改成功"
}
```

---

### 7. 查询用户列表（仅管理员）

**GET** `/user/list`

查询用户列表，支持分页和筛选（需要管理员权限）

**请求头：**
```
Authorization: Bearer <admin-token>
```

**查询参数：**
- `page` (可选): 页码，默认1
- `pageSize` (可选): 每页数量，默认20
- `keyword` (可选): 搜索关键词（用户名、邮箱、手机号、真实姓名）
- `role` (可选): 角色筛选（admin、manager、user）
- `isActive` (可选): 状态筛选（true/false）

**请求示例：**
```
GET /user/list?page=1&pageSize=10&keyword=test&role=user&isActive=true
```

**响应示例：**
```json
{
  "success": true,
  "data": {
    "users": [
      {
        "_id": "65a1b2c3d4e5f6g7h8i9j0k1",
        "username": "testuser",
        "email": "test@example.com",
        "phone": "13800138000",
        "realName": "测试用户",
        "role": "user",
        "isActive": true,
        "lastLoginAt": "2026-01-05T10:30:00.000Z",
        "createdAt": "2026-01-01T00:00:00.000Z"
      }
    ],
    "total": 100,
    "page": 1,
    "pageSize": 10,
    "totalPages": 10
  }
}
```

---

### 8. 获取指定用户信息（仅管理员）

**GET** `/user/:id`

获取指定用户的信息（需要管理员权限）

**请求头：**
```
Authorization: Bearer <admin-token>
```

**路径参数：**
- `id`: 用户ID

**响应示例：**
```json
{
  "success": true,
  "data": {
    "_id": "65a1b2c3d4e5f6g7h8i9j0k1",
    "username": "testuser",
    "email": "test@example.com",
    "phone": "13800138000",
    "realName": "测试用户",
    "role": "user",
    "isActive": true
  }
}
```

---

### 9. 更新指定用户信息（仅管理员）

**PUT** `/user/:id`

更新指定用户的信息（需要管理员权限）

**请求头：**
```
Authorization: Bearer <admin-token>
```

**路径参数：**
- `id`: 用户ID

**请求体：**
```json
{
  "email": "newemail@example.com",
  "role": "manager",
  "isActive": true
}
```

**响应示例：**
```json
{
  "success": true,
  "message": "用户信息更新成功",
  "data": {
    "_id": "65a1b2c3d4e5f6g7h8i9j0k1",
    "username": "testuser",
    "email": "newemail@example.com",
    "role": "manager",
    "isActive": true
  }
}
```

---

### 10. 删除用户（仅管理员）

**DELETE** `/user/:id`

删除用户（软删除，设置为非激活状态）（需要管理员权限）

**请求头：**
```
Authorization: Bearer <admin-token>
```

**路径参数：**
- `id`: 用户ID

**响应示例：**
```json
{
  "success": true,
  "message": "用户删除成功"
}
```

---

## 用户角色

系统支持三种用户角色：

1. **admin**: 管理员，拥有所有权限
2. **manager**: 经理，拥有部分管理权限
3. **user**: 普通用户，只能管理自己的信息

## 错误响应

所有接口在出错时都会返回统一的错误格式：

```json
{
  "success": false,
  "message": "错误信息",
  "statusCode": 400
}
```

常见错误码：
- `400`: 请求参数错误
- `401`: 未授权（token无效或过期）
- `403`: 权限不足
- `404`: 资源不存在
- `409`: 资源冲突（如用户名已存在）

## 环境变量

建议在 `.env` 文件中配置以下环境变量：

```env
JWT_SECRET=your-secret-key-change-in-production
```

如果不设置，系统会使用默认值（仅用于开发环境）。

## 安全建议

1. **生产环境必须设置强密码的 JWT_SECRET**
2. **密码要求**：至少6个字符，包含大小写字母和数字
3. **Token有效期**：默认7天，可在 `auth.module.ts` 中修改
4. **HTTPS**：生产环境建议使用HTTPS传输

