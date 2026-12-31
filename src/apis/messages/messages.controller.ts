import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  ValidationPipe,
  UseGuards,
  Req,
  NotFoundException,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { MessagesService } from './messages.service';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateMessageDto } from './dto/update-message.dto';
import { UpdateMessageStatusDto } from './dto/update-message-status.dto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SessionGuard,
  AuthedRequest,
  assertSelf,
  assertOneOf,
  me,
} from '../../common/auth/session';

/**
 * Mensajes: todas las rutas piden sesión y solo dejan ver o tocar chats donde el usuario participa
 * (emisor o receptor). Las rutas que ninguna app usa y que exponían o borraban mensajes ajenos quedan
 * desactivadas (404), sin borrar su código.
 */
@ApiBearerAuth()
@UseGuards(SessionGuard)
@Controller('messages')
export class MessagesController {
  constructor(
    private readonly messagesService: MessagesService,
    private readonly prisma: PrismaService,
  ) {}

  private async assertInChat(req: AuthedRequest, chatId: number) {
    const chat = await this.prisma.chat.findUnique({
      where: { id: chatId },
      select: { issuer_id: true, receiver_id: true },
    });
    if (!chat) throw new NotFoundException('Chat no encontrado');
    assertOneOf(
      req,
      [chat.issuer_id, chat.receiver_id],
      'No participas en este chat',
    );
  }

  private disabled(): never {
    throw new NotFoundException('Ruta desactivada');
  }

  @Post()
  async create(
    @Req() req: AuthedRequest,
    @Body(ValidationPipe) createMessageDto: CreateMessageDto,
  ) {
    // Solo a nombre propio y en un chat donde participa
    assertSelf(
      req,
      createMessageDto.issuer_id,
      'Solo puedes enviar mensajes a tu nombre',
    );
    await this.assertInChat(req, Number(createMessageDto.chat_id));
    return this.messagesService.create(createMessageDto);
  }

  @Get()
  findAll() {
    // Desactivada: listaba todos los mensajes (o los de cualquier chat/usuario) y ninguna app la usa
    return this.disabled();
  }

  @Get('get-chat/:issuerId/:receiverId')
  async getChat(
    @Req() req: AuthedRequest,
    @Param('issuerId', ParseIntPipe) issuerId: number,
    @Param('receiverId', ParseIntPipe) receiverId: number,
    @Query('userId') userId?: string,
  ) {
    assertOneOf(req, [issuerId, receiverId], 'No participas en este chat');
    if (userId) assertSelf(req, userId);
    return this.messagesService.getChat(
      issuerId,
      receiverId,
      userId ? +userId : undefined,
    );
  }

  @Get('get-chat-by-user/:chatId/:userId')
  async getChatByUser(
    @Req() req: AuthedRequest,
    @Param('chatId', ParseIntPipe) chatId: number,
    @Param('userId') userId: string,
  ) {
    assertSelf(req, userId);
    await this.assertInChat(req, chatId);
    return this.messagesService.getChatByUser(chatId, me(req));
  }

  @Get('get-more-messages/:chatId/:userId')
  async getMoreMessages(
    @Req() req: AuthedRequest,
    @Param('chatId', ParseIntPipe) chatId: number,
    @Param('userId') userId: string,
    @Query('beforeMessageId') beforeMessageId?: string,
  ) {
    assertSelf(req, userId);
    await this.assertInChat(req, chatId);
    return this.messagesService.getMoreMessages(
      chatId,
      me(req),
      beforeMessageId ? +beforeMessageId : undefined,
    );
  }

  @Get('by-chat/:chatId')
  findByChat() {
    return this.disabled();
  }

  @Get('by-user/:userId')
  findByUser() {
    return this.disabled();
  }

  @Get(':id')
  findOne() {
    return this.disabled();
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body(ValidationPipe) dto: UpdateMessageDto) {
    void id;
    void dto;
    return this.disabled();
  }

  /** Aceptar o rechazar la propuesta de un mensaje: solo quien participa en ese chat. */
  @Patch('status/:id')
  async updateStatus(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body(ValidationPipe) updateStatusDto: UpdateMessageStatusDto,
  ) {
    const msg = await this.prisma.message.findUnique({
      where: { id },
      select: { issuer_id: true, receiver_id: true },
    });
    if (!msg) throw new NotFoundException('Mensaje no encontrado');
    assertOneOf(
      req,
      [msg.issuer_id, msg.receiver_id],
      'No participas en este chat',
    );
    return this.messagesService.updateStatus(id, updateStatusDto);
  }

  @Delete(':id')
  remove() {
    return this.disabled();
  }

  @Post('fix-orphaned-proposals')
  fixOrphanedProposals() {
    // Desactivada: tarea de mantenimiento que cualquiera podía disparar
    return this.disabled();
  }
}
