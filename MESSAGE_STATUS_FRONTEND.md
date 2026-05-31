# Sistema de Estados de Mensajes - Guía para Frontend

## 📋 Estados Disponibles

El sistema de mensajes tiene 4 estados principales:

### 1. `sent` (Enviado)
- **Cuándo**: Cuando el mensaje se crea en el servidor
- **Significado**: El mensaje fue enviado pero aún no ha llegado al dispositivo del receptor
- **Timestamp**: `created_at` (automático)
- **Icono sugerido**: ⏳ o ✓ (check simple)

### 2. `delivered` (Entregado)
- **Cuándo**: Cuando el mensaje llega al dispositivo del receptor (está conectado)
- **Significado**: El mensaje llegó al dispositivo del receptor pero aún no lo ha abierto/visto
- **Timestamp**: `delivered_at` (se actualiza automáticamente)
- **Icono sugerido**: ✓✓ (doble check gris)
- **Para el frontend**: Este es el estado cuando el receptor está online pero no ha abierto el chat

### 3. `read` (Leído/Visto)
- **Cuándo**: Cuando el receptor abre el chat y ve los mensajes
- **Significado**: El mensaje fue visto por el receptor
- **Timestamp**: `read_at` (se actualiza automáticamente)
- **Icono sugerido**: ✓✓ (doble check azul) o 👁️
- **Para el frontend**: Este es el estado cuando el receptor abrió el chat

### 4. `failed` (Fallido)
- **Cuándo**: Cuando el mensaje no se pudo enviar
- **Significado**: Error al enviar el mensaje
- **Timestamp**: `created_at` (no se actualiza)
- **Icono sugerido**: ❌ o ⚠️

## 🔄 Flujo de Estados

```
1. Usuario envía mensaje
   ↓
   message_status: "sent"
   created_at: [fecha actual]
   
2. Mensaje llega al receptor (si está conectado)
   ↓
   message_status: "delivered"
   delivered_at: [fecha actual]
   
3. Receptor abre el chat
   ↓
   message_status: "read"
   read_at: [fecha actual]
   is_read: true
```

## 📡 Endpoints y Eventos Socket

### API REST

#### 1. Crear Mensaje
```http
POST /messages
Content-Type: application/json

{
  "issuer_id": 1,
  "receiver_id": 2,
  "chat_id": 123,
  "message": "Hola, ¿cómo estás?",
  "type_message": "normal",
  "last_message_sender": "1",
  "message_status": "sent" // Opcional, por defecto es "sent"
}
```

**Respuesta:**
```json
{
  "status": "success",
  "message": "Mensaje creado exitosamente",
  "data": {
    "id": 456,
    "message": "Hola, ¿cómo estás?",
    "message_status": "sent",
    "created_at": "2024-01-15T10:30:00Z",
    "delivered_at": null,
    "read_at": null,
    "is_read": false,
    "issuer": { ... },
    "receiver": { ... }
  }
}
```

#### 2. Actualizar Estado de Mensaje
```http
PATCH /messages/status/:id
Content-Type: application/json

{
  "message_status": "delivered" // o "read"
}
```

**Respuesta:**
```json
{
  "status": "success",
  "message": "Estado actualizado exitosamente",
  "data": {
    "id": 456,
    "message_status": "delivered",
    "delivered_at": "2024-01-15T10:30:05Z",
    "read_at": null,
    "is_read": false,
    ...
  }
}
```

#### 3. Obtener Mensajes de un Chat
```http
GET /messages/by-chat/:chatId?userId=2
```

**Nota**: Si proporcionas `userId`, todos los mensajes del chat se marcarán automáticamente como `read` para ese usuario.

### Socket Events

#### 1. Enviar Mensaje
```javascript
socket.emit('send-message', {
  issuer_id: 1,
  receiver_id: 2,
  chat_id: 123,
  message: "Hola",
  type_message: "normal",
  room: "chat_123"
});
```

**Respuesta del servidor:**
```javascript
socket.on('send-message', (data) => {
  // data.newMessage contiene el mensaje creado
  console.log(data.newMessage.message_status); // "sent"
});
```

#### 2. Recibir Mensaje (Receptor)
```javascript
socket.on('received-message', async (data) => {
  // El mensaje llega con status "sent"
  // El backend automáticamente lo marca como "delivered" cuando llega al socket del receptor
  
  // Si el chat NO está abierto, el mensaje queda en "delivered"
  // Si el chat está abierto, debes marcarlo como "read"
  if (chatIsOpen) {
    await updateMessageStatus(data.id, 'read');
  }
});
```

#### 3. Marcar como Leído
```javascript
socket.emit('messageRead', {
  user: {
    previous_message: {
      chat_id: 123
    }
  }
});
```

**O usar el endpoint REST:**
```javascript
PATCH /messages/status/:messageId
{
  "message_status": "read"
}
```

#### 4. Evento: Chat Marcado como Leído (Actualizar Card sin Refrescar)
Cuando se marca un chat como leído, el backend emite un evento para actualizar la UI:

```javascript
socket.on('chat-marked-as-read', (data) => {
  // data = {
  //   success: true,
  //   chat_id: 123,
  //   unread_count: 0,
  //   has_unread_messages: false,
  //   timestamp: "2024-01-01T12:00:00.000Z"
  // }
  
  // Actualizar el estado del chat en tu lista de chats
  setChats(prevChats => 
    prevChats.map(chat => 
      chat.id === data.chat_id 
        ? { 
            ...chat, 
            unread_count: data.unread_count,
            has_unread_messages: data.has_unread_messages,
            // Remover el degradado azul si has_unread_messages es false
          }
        : chat
    )
  );
});
```

**También recibirás el evento `get-chats-user` con la lista completa actualizada:**
```javascript
socket.on('get-chats-user', (data) => {
  // data = {
  //   success: true,
  //   chats: [...] // Lista completa de chats actualizada
  // }
  setChats(data.chats);
});
```

## 💻 Implementación en Frontend

### Ejemplo React/Next.js

```typescript
// Tipos
type MessageStatus = 'sent' | 'delivered' | 'read' | 'failed';

interface Message {
  id: number;
  message: string;
  message_status: MessageStatus;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
  is_read: boolean;
  issuer_id: number;
  receiver_id: number;
}

// Componente de Mensaje
const MessageBubble = ({ message, currentUserId }: { message: Message, currentUserId: number }) => {
  const isMyMessage = message.issuer_id === currentUserId;
  
  const getStatusIcon = () => {
    if (!isMyMessage) return null; // Solo mostrar estados en mis mensajes
    
    switch (message.message_status) {
      case 'sent':
        return <span>✓</span>; // Check simple
      case 'delivered':
        return <span>✓✓</span>; // Doble check gris
      case 'read':
        return <span className="text-blue-500">✓✓</span>; // Doble check azul
      case 'failed':
        return <span className="text-red-500">⚠️</span>; // Error
      default:
        return null;
    }
  };

  const getStatusText = () => {
    if (!isMyMessage) return null;
    
    switch (message.message_status) {
      case 'sent':
        return 'Enviado';
      case 'delivered':
        return `Entregado ${message.delivered_at ? formatTime(message.delivered_at) : ''}`;
      case 'read':
        return `Visto ${message.read_at ? formatTime(message.read_at) : ''}`;
      case 'failed':
        return 'Error al enviar';
      default:
        return '';
    }
  };

  return (
    <div className={`message ${isMyMessage ? 'my-message' : 'other-message'}`}>
      <p>{message.message}</p>
      <div className="message-status">
        {getStatusIcon()}
        <span className="status-text">{getStatusText()}</span>
      </div>
    </div>
  );
};

// Hook para manejar estados de mensajes
const useMessageStatus = () => {
  const socket = useSocket();
  
  // Cuando recibes un mensaje pero no lo has abierto, marcarlo como delivered
  const markAsDelivered = async (messageId: number) => {
    try {
      await fetch(`/api/messages/status/${messageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message_status: 'delivered' })
      });
    } catch (error) {
      console.error('Error marking as delivered:', error);
    }
  };
  
  // Cuando abres un chat, marcar todos como read
  const markChatAsRead = async (chatId: number, userId: number) => {
    try {
      // Opción 1: Usar el endpoint que automáticamente marca como read
      await fetch(`/api/messages/by-chat/${chatId}?userId=${userId}`);
      
      // Opción 2: Usar socket
      socket.emit('messageRead', {
        user: {
          previous_message: { chat_id: chatId }
        }
      });
    } catch (error) {
      console.error('Error marking chat as read:', error);
    }
  };
  
  return { markAsDelivered, markChatAsRead };
};

// Uso en componente de Chat
const ChatComponent = ({ chatId, userId }: { chatId: number, userId: number }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const socket = useSocket();
  const { markAsDelivered, markChatAsRead } = useMessageStatus();
  
  useEffect(() => {
    // Cargar mensajes del chat
    const loadMessages = async () => {
      const response = await fetch(`/api/messages/by-chat/${chatId}?userId=${userId}`);
      const data = await response.json();
      setMessages(data.data);
    };
    
    loadMessages();
    
    // Marcar chat como leído al abrir
    markChatAsRead(chatId, userId);
  }, [chatId, userId]);
  
  useEffect(() => {
    // Escuchar nuevos mensajes
    socket.on('received-message', async (data) => {
      // Agregar mensaje a la lista
      setMessages(prev => [...prev, data]);
      
      // Si el chat está abierto, marcar como read
      if (data.receiver_id === userId) {
        // El backend automáticamente marca como "delivered" cuando llega al socket
        // Si el chat está visible, marcarlo como "read" (porque el usuario está viendo el chat)
        await fetch(`/api/messages/status/${data.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message_status: 'read' })
        });
      }
    });
    
    return () => {
      socket.off('received-message');
    };
  }, [userId]);
  
  return (
    <div className="chat">
      {messages.map(message => (
        <MessageBubble 
          key={message.id} 
          message={message} 
          currentUserId={userId} 
        />
      ))}
    </div>
  );
};
```

## 📊 Conteo de Mensajes No Leídos

El campo `unread_count` se calcula automáticamente basándose en:
- `is_read: false` 
- `receiver_id` = tu usuario
- `message_status` != 'read'

**Para obtener el conteo total:**
```javascript
// Usando socket
socket.on('unread-count', (data) => {
  console.log('Mensajes no leídos:', data.unreadMessagesCount);
});

// O usando el endpoint
GET /messages/by-user/:userId
// Filtrar mensajes con is_read: false
```

## 🎯 Actualizar Card de Chat sin Refrescar

Cuando un usuario abre un chat, todos los mensajes se marcan como `read` automáticamente. Para actualizar la card azul sin refrescar la página:

### Opción 1: Escuchar evento `chat-marked-as-read` (Recomendado)
```typescript
// En tu componente de lista de chats
useEffect(() => {
  socket.on('chat-marked-as-read', (data) => {
    // Actualizar solo el chat específico
    setChats(prevChats => 
      prevChats.map(chat => 
        chat.id === data.chat_id 
          ? { 
              ...chat, 
              unread_count: 0,
              has_unread_messages: false,
              // Remover clases CSS de degradado azul
            }
          : chat
      )
    );
  });

  return () => {
    socket.off('chat-marked-as-read');
  };
}, []);
```

### Opción 2: Escuchar evento `get-chats-user` (Lista completa)
```typescript
useEffect(() => {
  socket.on('get-chats-user', (data) => {
    if (data.success) {
      // Actualizar toda la lista de chats
      setChats(data.chats);
    }
  });

  return () => {
    socket.off('get-chats-user');
  };
}, []);
```

### Ejemplo completo: Componente de Lista de Chats
```typescript
interface Chat {
  id: number;
  user_id: number;
  previous_message: {
    id: number;
    message: string;
    unread_count: number;
  };
  unread_count: number;
  has_unread_messages: boolean;
  // ... otros campos
}

const ChatList = ({ userId }: { userId: number }) => {
  const [chats, setChats] = useState<Chat[]>([]);
  const socket = useSocket();

  useEffect(() => {
    // Cargar chats iniciales
    const loadChats = async () => {
      const response = await fetch(`/api/messages/get-chats-user/${userId}`);
      const data = await response.json();
      setChats(data.chats);
    };
    loadChats();

    // Escuchar actualizaciones cuando se marca un chat como leído
    socket.on('chat-marked-as-read', (data) => {
      setChats(prevChats => 
        prevChats.map(chat => 
          chat.id === data.chat_id 
            ? { 
                ...chat, 
                unread_count: 0,
                has_unread_messages: false,
              }
            : chat
        )
      );
    });

    // Escuchar actualizaciones completas de la lista
    socket.on('get-chats-user', (data) => {
      if (data.success) {
        setChats(data.chats);
      }
    });

    return () => {
      socket.off('chat-marked-as-read');
      socket.off('get-chats-user');
    };
  }, [userId, socket]);

  return (
    <div className="chat-list">
      {chats.map(chat => (
        <div 
          key={chat.id}
          className={`chat-card ${
            chat.has_unread_messages ? 'bg-blue-gradient' : 'bg-white'
          }`}
        >
          <div className="chat-info">
            <h3>{chat.other_user?.first_name}</h3>
            <p>{chat.previous_message?.message}</p>
          </div>
          {chat.unread_count > 0 && (
            <span className="unread-badge">{chat.unread_count}</span>
          )}
        </div>
      ))}
    </div>
  );
};
```

## 🎨 Sugerencias de UI

1. **Estados visuales:**
   - `sent`: Check simple gris (✓)
   - `delivered`: Doble check gris (✓✓)
   - `read`: Doble check azul (✓✓) o con icono de ojo (👁️)
   - `failed`: Icono de error (❌)

2. **Timestamps:**
   - Mostrar "Enviado" para `sent`
   - Mostrar "Entregado a las [hora]" para `delivered`
   - Mostrar "Visto a las [hora]" para `read`

3. **Animaciones:**
   - Cuando cambia de `sent` a `delivered`, animar el icono
   - Cuando cambia a `read`, cambiar el color a azul

## ⚠️ Notas Importantes

1. **Automático**: Cuando abres un chat usando `GET /messages/get-chat/:issuerId/:receiverId` o `GET /messages/by-chat/:chatId?userId=X`, todos los mensajes recibidos se marcan automáticamente como `read` y el `unread_count` se actualiza a 0.

2. **Socket**: El evento `messageRead` también marca todos los mensajes del chat como leídos y emite `chat-marked-as-read` para actualizar la UI.

3. **Timestamps**: Los campos `delivered_at` y `read_at` se actualizan automáticamente cuando cambias el estado.

4. **is_read**: Este campo es un booleano rápido para consultas. Se actualiza automáticamente cuando `message_status` cambia a `read`.

5. **has_unread_messages**: Campo booleano que indica si hay mensajes no leídos. Úsalo para mostrar/ocultar el degradado azul en la card del chat.

6. **Actualización sin refrescar**: Escucha el evento `chat-marked-as-read` para actualizar la card del chat sin necesidad de refrescar la página.

