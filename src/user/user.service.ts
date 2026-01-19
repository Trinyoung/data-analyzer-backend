import {
  Injectable,
  Logger,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { User, UserDocument } from './schemas/user.schema';
import { RegisterDto } from './dto/register.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { QueryUsersDto } from './dto/query-users.dto';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);
  private readonly SALT_ROUNDS = 10;

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
  ) {}

  /**
   * 注册新用户
   */
  async register(registerDto: RegisterDto): Promise<UserDocument> {
    const { username, password, email, phone, realName } = registerDto;

    // 检查用户名是否已存在
    const existingUser = await this.userModel.findOne({ username }).exec();
    if (existingUser) {
      throw new ConflictException('用户名已存在');
    }

    // 检查邮箱是否已存在（如果提供了邮箱）
    if (email) {
      const existingEmail = await this.userModel.findOne({ email }).exec();
      if (existingEmail) {
        throw new ConflictException('邮箱已被使用');
      }
    }

    // 检查手机号是否已存在（如果提供了手机号）
    if (phone) {
      const existingPhone = await this.userModel.findOne({ phone }).exec();
      if (existingPhone) {
        throw new ConflictException('手机号已被使用');
      }
    }

    // 加密密码
    const hashedPassword = await bcrypt.hash(password, this.SALT_ROUNDS);

    // 创建用户
    const user = new this.userModel({
      username,
      password: hashedPassword,
      email,
      phone,
      realName,
      role: 'user', // 默认角色
      isActive: true,
    });

    await user.save();

    // 返回用户信息（不包含密码）
    const userObj = user.toObject();
    delete userObj.password;
    this.logger.log(`新用户注册成功: ${username}`);

    return userObj as UserDocument;
  }

  /**
   * 根据用户名、邮箱或手机号查找用户（包含密码）
   */
  async findByUsernameOrEmailOrPhone(
    identifier: string,
  ): Promise<UserDocument | null> {
    return this.userModel
      .findOne({
        $or: [
          { username: identifier },
          { email: identifier },
          { phone: identifier },
        ],
      })
      .select('+password') // 包含密码字段
      .exec();
  }

  /**
   * 根据ID查找用户（不包含密码）
   */
  async findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  /**
   * 验证密码
   */
  async validatePassword(
    password: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(password, hashedPassword);
  }

  /**
   * 更新用户信息
   */
  async updateUser(
    userId: string,
    updateDto: UpdateUserDto,
  ): Promise<UserDocument> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    // 如果更新邮箱，检查是否已被使用
    if (updateDto.email && updateDto.email !== user.email) {
      const existingEmail = await this.userModel
        .findOne({ email: updateDto.email })
        .exec();
      if (existingEmail) {
        throw new ConflictException('邮箱已被使用');
      }
    }

    // 如果更新手机号，检查是否已被使用
    if (updateDto.phone && updateDto.phone !== user.phone) {
      const existingPhone = await this.userModel
        .findOne({ phone: updateDto.phone })
        .exec();
      if (existingPhone) {
        throw new ConflictException('手机号已被使用');
      }
    }

    // 更新用户信息
    Object.assign(user, updateDto);
    await user.save();

    // 返回用户信息（不包含密码）
    const userObj = user.toObject();
    delete userObj.password;
    this.logger.log(`用户信息更新成功: ${user.username} (${userId})`);

    return userObj as UserDocument;
  }

  /**
   * 修改密码
   */
  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDto,
  ): Promise<void> {
    const user = await this.userModel
      .findById(userId)
      .select('+password')
      .exec();
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    // 验证旧密码
    const isOldPasswordValid = await this.validatePassword(
      changePasswordDto.oldPassword,
      user.password,
    );
    if (!isOldPasswordValid) {
      throw new BadRequestException('旧密码不正确');
    }

    // 加密新密码
    const hashedPassword = await bcrypt.hash(
      changePasswordDto.newPassword,
      this.SALT_ROUNDS,
    );

    // 更新密码
    user.password = hashedPassword;
    await user.save();

    this.logger.log(`用户密码修改成功: ${user.username} (${userId})`);
  }

  /**
   * 查询用户列表
   */
  async queryUsers(queryDto: QueryUsersDto): Promise<{
    users: UserDocument[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    const {
      page = 1,
      pageSize = 20,
      keyword,
      role,
      isActive,
    } = queryDto;

    // 构建查询条件
    const filter: any = {};

    if (keyword) {
      filter.$or = [
        { username: { $regex: keyword, $options: 'i' } },
        { email: { $regex: keyword, $options: 'i' } },
        { phone: { $regex: keyword, $options: 'i' } },
        { realName: { $regex: keyword, $options: 'i' } },
      ];
    }

    if (role) {
      filter.role = role;
    }

    if (isActive !== undefined) {
      filter.isActive = isActive;
    }

    // 查询总数
    const total = await this.userModel.countDocuments(filter).exec();

    // 查询用户列表
    const users = await this.userModel
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .exec();

    // 移除密码字段
    const usersWithoutPassword = users.map((user) => {
      const userObj = user.toObject();
      delete userObj.password;
      return userObj;
    });

    return {
      users: usersWithoutPassword as UserDocument[],
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * 删除用户（软删除：设置为非激活状态）
   */
  async deleteUser(userId: string): Promise<void> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    // 软删除：设置为非激活状态
    user.isActive = false;
    await user.save();

    this.logger.log(`用户已删除（软删除）: ${user.username} (${userId})`);
  }

  /**
   * 更新最后登录信息
   */
  async updateLastLogin(userId: string, ip?: string): Promise<void> {
    await this.userModel
      .findByIdAndUpdate(userId, {
        lastLoginAt: new Date(),
        lastLoginIp: ip,
      })
      .exec();
  }
}

