import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  UseGuards,
  Req,
  NotFoundException,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  SessionGuard,
  AuthedRequest,
  assertSelf,
} from '../../common/auth/session';

/** Rutas HTTP del socket que ninguna app usa: mandaban mensajes o avisos a nombre de cualquiera. */
const disabled = (): never => {
  throw new NotFoundException('Ruta desactivada');
};
import { SocketService } from './socket.service';
import { SocketGateway } from './socket.gateway';

@ApiBearerAuth()
@UseGuards(SessionGuard)
@Controller('socket')
export class SocketController {
  constructor(
    private socketService: SocketService,
    private socketGateway: SocketGateway,
  ) {}

  @Get('online-users')
  getOnlineUsers() {
    return disabled();
  }

  @Post('send-to-user/:userId')
  sendToUser() {
    return disabled();
  }

  @Post('send-to-room/:room')
  sendToRoom() {
    return disabled();
  }

  @Post('broadcast')
  broadcast() {
    return disabled();
  }

  // Endpoints específicos para mensajes
  @Get('user-chat-summaries/:userId')
  getUserChatSummaries() {
    return disabled();
  }

  @Post('mark-message-delivered/:messageId')
  markMessageDelivered() {
    return disabled();
  }

  @Post('mark-message-read')
  markMessageRead() {
    return disabled();
  }

  @Get('messages-participant/:chatId/:userId')
  getMessagesParticipant() {
    return disabled();
  }

  @Post('send-message')
  sendMessage() {
    return disabled();
  }

  // Endpoints adicionales
  @Get('user-connected/:userId')
  getUserConnected() {
    return disabled();
  }

  @Get('get-chats-user/:userId')
  async getChatsUser(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
  ) {
    assertSelf(req, userId, 'Solo puedes ver tus propios chats');
    const chats = await this.socketService.getUserChatSummaries(userId);
    return {
      success: true,
      chats: chats,
    };
  }
}
