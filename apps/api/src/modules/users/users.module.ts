import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ADMINS, AuthUser, CurrentUser, Roles, STAFF } from '../../common/auth/decorators';
import {
  BulkShiftDto,
  CreateShiftDto,
  CreateSkillDto,
  CreateTeamDto,
  CreateUserDto,
  ShiftListQuery,
  SkillListQuery,
  UpdateMeDto,
  UpdateShiftDto,
  UpdateSkillDto,
  UpdateTeamDto,
  UpdateUserDto,
  UserListQuery,
} from './users.dto';
import { UsersService } from './users.service';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly svc: UsersService) {}

  @Roles(...STAFF) @Get() list(@Query() q: UserListQuery) { return this.svc.list(q); }

  /** Update own profile: language, digit style, calendar, password. */
  @Patch('me') updateMe(@CurrentUser() u: AuthUser, @Body() dto: UpdateMeDto) { return this.svc.updateMe(u.id, dto); }

  @Roles(...STAFF) @Get(':id') get(@Id() id: string) { return this.svc.get(id); }
  @Roles(...ADMINS) @Post() create(@CurrentUser() u: AuthUser, @Body() dto: CreateUserDto) { return this.svc.create(u, dto); }
  @Roles(...ADMINS) @Patch(':id') update(@CurrentUser() u: AuthUser, @Id() id: string, @Body() dto: UpdateUserDto) { return this.svc.update(u, id, dto); }
  /** Deactivates the user (soft delete) and revokes their sessions. */
  @Roles(...ADMINS) @Delete(':id') deactivate(@CurrentUser() u: AuthUser, @Id() id: string) { return this.svc.deactivate(u, id); }
}

@ApiTags('Users')
@ApiBearerAuth()
@Controller('teams')
export class TeamsController {
  constructor(private readonly svc: UsersService) {}
  @Roles(...STAFF) @Get() list() { return this.svc.listTeams(); }
  @Roles(...STAFF) @Get(':id') get(@Id() id: string) { return this.svc.getTeam(id); }
  @Roles(...ADMINS) @Post() create(@Body() dto: CreateTeamDto) { return this.svc.createTeam(dto); }
  @Roles(...ADMINS) @Patch(':id') update(@Id() id: string, @Body() dto: UpdateTeamDto) { return this.svc.updateTeam(id, dto); }
  @Roles(...ADMINS) @Delete(':id') @HttpCode(204) remove(@Id() id: string) { return this.svc.deleteTeam(id); }
}

@ApiTags('Users')
@ApiBearerAuth()
@Controller('shifts')
export class ShiftsController {
  constructor(private readonly svc: UsersService) {}
  @Roles('TECHNICIAN', ...STAFF) @Get() list(@CurrentUser() u: AuthUser, @Query() q: ShiftListQuery) {
    // Technicians only see their own shifts.
    return this.svc.listShifts(u.role === 'TECHNICIAN' ? { ...q, userId: u.id } : q);
  }
  @Roles(...STAFF) @Post() create(@Body() dto: CreateShiftDto) { return this.svc.createShift(dto); }
  /** Generate recurring daily shifts for several technicians. */
  @Roles(...STAFF) @Post('bulk') bulk(@Body() dto: BulkShiftDto) { return this.svc.bulkShifts(dto); }
  @Roles(...STAFF) @Patch(':id') update(@Id() id: string, @Body() dto: UpdateShiftDto) { return this.svc.updateShift(id, dto); }
  @Roles(...STAFF) @Delete(':id') @HttpCode(204) remove(@Id() id: string) { return this.svc.deleteShift(id); }
}

@ApiTags('Users')
@ApiBearerAuth()
@Controller('skills')
export class SkillsController {
  constructor(private readonly svc: UsersService) {}
  @Roles(...STAFF) @Get() list(@Query() q: SkillListQuery) { return this.svc.listSkills(q); }
  @Roles(...ADMINS, 'SUPERVISOR') @Post() create(@Body() dto: CreateSkillDto) { return this.svc.createSkill(dto); }
  @Roles(...ADMINS, 'SUPERVISOR') @Patch(':id') update(@Id() id: string, @Body() dto: UpdateSkillDto) { return this.svc.updateSkill(id, dto); }
  @Roles(...ADMINS, 'SUPERVISOR') @Delete(':id') @HttpCode(204) remove(@Id() id: string) { return this.svc.deleteSkill(id); }
}

@Module({
  controllers: [UsersController, TeamsController, ShiftsController, SkillsController],
  providers: [UsersService],
})
export class UsersModule {}
