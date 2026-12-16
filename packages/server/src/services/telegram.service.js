/**
 * Telegram Notification Service
 * Handles sending messages to Telegram via Bot API
 */
export function isTelegramBotToken(token) {
    return typeof token === 'string' && /^[1-9][0-9]{0,19}:[A-Za-z0-9_-]{30,64}$/.test(token);
}

class TelegramService {
    /**
     * Send a Telegram message
     * @param {string} chatId - The recipient's chat ID
     * @param {string} message - The message content
     * @param {string} [token] - Optional custom bot token
     */
    static async send(chatId, message, token = null) {
        try {
            const botToken = token || process.env.TELEGRAM_BOT_TOKEN;

            if (!botToken) {
                console.warn('[Telegram] No bot token provided, and TELEGRAM_BOT_TOKEN not set.');
                return { success: false, error: 'Configuration Error: No Bot Token' };
            }

            if (!isTelegramBotToken(botToken)) {
                throw new Error('Invalid Telegram configuration');
            }
            const endpoint = new URL('https://api.telegram.org/');
            endpoint.pathname = '/bot' + botToken + '/sendMessage';
            const response = await fetch(endpoint, {
                redirect: 'error',
                method: 'POST',
                signal: AbortSignal.timeout(5000),
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chat_id: chatId,
                    text: message,
                    parse_mode: 'Markdown'
                })
            });

            const data = await response.json();

            if (!response.ok || !data.ok || !data.result?.message_id) {
                throw new Error('Telegram rejected the message');
            }
            return { success: true, messageId: data.result.message_id };
        } catch {
            // Transport errors and Telegram responses can include the credential-bearing URL.
            throw new Error('Telegram delivery failed');
        }
    }

    /**
     * Mock verification (In real app, user would send /start to bot)
     * This helper just sends a confirmation code
     */
    static async sendVerificationCode(chatId, code) {
        const message = `Your WebPulse Analytics verification code is: ${code}`;
        return TelegramService.send(chatId, message);
    }
}

export default TelegramService;
export const send = TelegramService.send;
export const sendVerificationCode = TelegramService.sendVerificationCode;
