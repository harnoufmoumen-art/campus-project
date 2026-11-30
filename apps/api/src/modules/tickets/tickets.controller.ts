import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles, STAFF } from '../../common/auth/decorators';
import {
  AssignTicketDto,
  ChangeSeverityDto,
  CreateCommentDto,
  CreateRatingDto,
  CreateTicketDto,
  MarkDuplicateDto,
  ReasonDto,
  ResolveTicketDto,
  TicketListQuery,
  VerifyTicketDto,
} from './tickets.dto';
import { TicketsService } from './tickets.service';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Tickets')
@ApiBearerAuth()
@Controller('tickets')
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  /** Report a problem. Reporters must attach ≥1 BEFORE media (optional for staff). Triggers auto-assignment and SLA timers. */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTicketDto) {
    return this.tickets.create(user, dto);
  }

  /** Staff list with filters, search (Arabic-normalized) and pagination. */
  @Roles(...STAFF)
  @Get()
  list(@Query() q: TicketListQuery) {
    return this.tickets.list(q);
  }

  /** Tickets reported by the current user. */
  @Get('mine')
  mine(@CurrentUser() user: AuthUser, @Query() q: TicketListQuery) {
    return this.tickets.mine(user, q);
  }

  /** Tickets assigned to the current technician (open + resolved by default). */
  @Roles('TECHNICIAN', ...STAFF)
  @Get('assigned')
  assigned(@CurrentUser() user: AuthUser, @Query() q: TicketListQuery) {
    return this.tickets.assigned(user, q);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.tickets.get(user, id);
  }

  /** Manually assign (or reassign) to a technician. */
  @Roles(...STAFF)
  @Post(':id/assign')
  @HttpCode(200)
  assign(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: AssignTicketDto) {
    return this.tickets.assign(user, id, dto);
  }

  /** Let the system pick the best technician now (skill → on shift → workload → building). */
  @Roles(...STAFF)
  @Post(':id/auto-assign')
  @HttpCode(200)
  autoAssign(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.tickets.autoAssignNow(user, id);
  }

  @Roles('TECHNICIAN')
  @Post(':id/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.tickets.accept(user, id);
  }

  /** Decline an assignment; the next eligible technician is tried, else supervisors are notified. */
  @Roles('TECHNICIAN')
  @Post(':id/decline')
  @HttpCode(200)
  decline(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: ReasonDto) {
    return this.tickets.decline(user, id, dto.reason);
  }

  /** Start work (ACCEPTED/REOPENED → IN_PROGRESS) or resume from ON_HOLD (SLA clock resumes). */
  @Roles('TECHNICIAN', 'SUPERVISOR')
  @Post(':id/start')
  @HttpCode(200)
  start(@CurrentUser() user: AuthUser, @Id() id: string) {
    return this.tickets.start(user, id);
  }

  /** Put on hold (waiting for parts, access…). Pauses the SLA clock. */
  @Roles('TECHNICIAN', 'SUPERVISOR')
  @Post(':id/hold')
  @HttpCode(200)
  hold(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: ReasonDto) {
    return this.tickets.hold(user, id, dto.reason);
  }

  /** Mark resolved. Requires a note and ≥1 AFTER media — enforced in the state machine and in-transaction. */
  @Roles('TECHNICIAN', 'SUPERVISOR')
  @Post(':id/resolve')
  @HttpCode(200)
  resolve(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: ResolveTicketDto) {
    return this.tickets.resolve(user, id, dto);
  }

  /** Reporter/supervisor verification: confirm → CLOSED, reject (with reason) → REOPENED. */
  @Roles('REPORTER', ...STAFF)
  @Post(':id/verify')
  @HttpCode(200)
  verify(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: VerifyTicketDto) {
    return this.tickets.verify(user, id, dto);
  }

  @Roles('REPORTER', ...STAFF)
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: ReasonDto) {
    return this.tickets.cancel(user, id, dto.reason);
  }

  @Roles(...STAFF)
  @Post(':id/mark-duplicate')
  @HttpCode(200)
  markDuplicate(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: MarkDuplicateDto) {
    return this.tickets.markDuplicate(user, id, dto);
  }

  /** Change priority; SLA deadlines are recomputed from the creation time. */
  @Roles(...STAFF)
  @Patch(':id/severity')
  changeSeverity(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: ChangeSeverityDto) {
    return this.tickets.changeSeverity(user, id, dto.severity, dto.reason);
  }

  /** Audit log entries for this ticket. */
  @Roles(...STAFF)
  @Get(':id/audit')
  audit(@Id() id: string) {
    return this.tickets.auditTrail(id);
  }

  @Post(':id/comments')
  comment(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: CreateCommentDto) {
    return this.tickets.comment(user, id, dto);
  }

  /** Reporter rates the fix (1–5) once the ticket is resolved or closed. */
  @Roles('REPORTER')
  @Post(':id/rating')
  rate(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: CreateRatingDto) {
    return this.tickets.rate(user, id, dto);
  }
}
