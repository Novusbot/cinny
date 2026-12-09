import { getMatrixToRoomEvent, getMatrixToUser } from '../../plugins/matrix-to';
import { sanitizeText } from '../../utils/sanitize';

export type ForwardHeader = {
  text: string;
  html: string;
};

export type ForwardHeaderOpts = {
  senderName: string;
  originalRoomName?: string;
  isDirectRoom: boolean;
  eventId: string;
  roomId: string;
  senderId?: string;
  viaServers?: string[];
};

/**
 * Строит заголовок "Переслано от ..." для пересланного сообщения.
 *
 * Личка (isDirectRoom) — название комнаты равно имени собеседника, поэтому
 * "из <Имя>" читается как "из Сергей". В этом случае оставляем только
 * отправителя, а имя ведёт на его профиль, а не на приватную комнату.
 */
export const buildForwardHeader = ({
  senderName,
  originalRoomName,
  isDirectRoom,
  eventId,
  roomId,
  senderId,
  viaServers,
}: ForwardHeaderOpts): ForwardHeader => {
  const name = senderName || 'Unknown';

  if (isDirectRoom || !originalRoomName) {
    const senderLink = senderId
      ? `<a href="${getMatrixToUser(senderId)}">@${sanitizeText(name)}</a>`
      : `@${sanitizeText(name)}`;

    return {
      text: `Переслано от @${name}\n`,
      html: `<sup><font color="#888888"><em>Переслано от:</em> ${senderLink}</font></sup><br/>`,
    };
  }

  const roomName = originalRoomName || roomId;
  const messageLink = getMatrixToRoomEvent(roomId, eventId, viaServers);

  return {
    text: `Переслано от ${name} из ${roomName}\n`,
    html: `<sup><font color="#888888"><em>Переслано от:</em> ${sanitizeText(
      name
    )} <em>из <a href="${messageLink}">${sanitizeText(roomName)}</a></em></font></sup><br/>`,
  };
};
