import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { UserService } from './user.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('user')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(private userService: UserService) {}

  /**
   * 获取当前用户信息
   * GET /user/profile
   */
  @Get('profile')
  async getProfile(@Request() req) {
    const user = await this.userService.findById(req.user._id.toString());
    if (!user) {
      return {
        success: false,
        message: '用户不存在',
      };
    }

    const userObj = user.toObject();
    delete userObj.password;

    return {
      success: true,
      data: userObj,
    };
  }

  /**
   * 更新当前用户信息
   * PUT /user/profile
   */
  @Put('profile')
  async updateProfile(@Request() req, @Body() updateDto: UpdateUserDto) {
    // 普通用户不能修改角色和状态
    if (req.user.role !== 'admin') {
      delete updateDto.role;
      delete updateDto.isActive;
    }

    const user = await this.userService.updateUser(
      req.user._id.toString(),
      updateDto,
    );

    return {
      success: true,
      message: '用户信息更新成功',
      data: user,
    };
  }

  /**
   * 修改当前用户密码
   * POST /user/change-password
   */
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @Request() req,
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    await this.userService.changePassword(
      req.user._id.toString(),
      changePasswordDto,
    );

    return {
      success: true,
      message: '密码修改成功',
    };
  }

  /**
   * 查询用户列表（仅管理员）
   * GET /user/list
   */
  @UseGuards(RolesGuard)
  @Roles('admin')
  @Get('list')
  async queryUsers(@Query() queryDto: QueryUsersDto) {
    const result = await this.userService.queryUsers(queryDto);
    return {
      success: true,
      data: result,
    };
  }

  /**
   * 获取指定用户信息（仅管理员）
   * GET /user/:id
   */
  @UseGuards(RolesGuard)
  @Roles('admin')
  @Get(':id')
  async getUserById(@Param('id') id: string) {
    const user = await this.userService.findById(id);
    if (!user) {
      return {
        success: false,
        message: '用户不存在',
      };
    }

    const userObj = user.toObject();
    delete userObj.password;

    return {
      success: true,
      data: userObj,
    };
  }

  /**
   * 更新指定用户信息（仅管理员）
   * PUT /user/:id
   */
  @UseGuards(RolesGuard)
  @Roles('admin')
  @Put(':id')
  async updateUser(
    @Param('id') id: string,
    @Body() updateDto: UpdateUserDto,
  ) {
    const user = await this.userService.updateUser(id, updateDto);
    return {
      success: true,
      message: '用户信息更新成功',
      data: user,
    };
  }

  /**
   * 删除用户（仅管理员，软删除）
   * DELETE /user/:id
   */
  @UseGuards(RolesGuard)
  @Roles('admin')
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async deleteUser(@Param('id') id: string) {
    await this.userService.deleteUser(id);
    return {
      success: true,
      message: '用户删除成功',
    };
  }
}

