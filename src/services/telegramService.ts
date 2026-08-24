export class TelegramService {
  /**
   * Sends a message to a specific Telegram chat using a bot token.
   * @param botToken The bot token from BotFather
   * @param chatId The chat ID of the user to send the message to
   * @param message The text message to send
   */
  static async sendMessage(botToken: string, chatId: string, message: string): Promise<boolean> {
    if (!botToken || !chatId) {
      console.error('[TelegramService] Missing botToken or chatId');
      return false;
    }

    try {
      const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'HTML',
        }),
      });

      if (!response.ok) {
        const errorData = await response.text();
        console.error(`[TelegramService] Failed to send message: ${response.status} ${response.statusText}`, errorData);
        return false;
      }

      console.log(`[TelegramService] Successfully sent message to chat ${chatId}`);
      return true;
    } catch (error) {
      console.error('[TelegramService] Error sending message:', error);
      return false;
    }
  }
}
