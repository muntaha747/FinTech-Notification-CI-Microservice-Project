// Email channel. Uses SMTP (for example Amazon SES SMTP) when configured.
// Without SMTP_HOST it uses nodemailer's JSON transport, which builds the email but sends nothing.
import nodemailer from 'nodemailer';

export function createEmailChannel(config, logger) {
  const transport = config.SMTP_HOST
    ? nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_PORT === 465,
        auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } : undefined,
        // Fail fast instead of hanging a request on a dead SMTP server.
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10000,
      })
    : nodemailer.createTransport({ jsonTransport: true });

  return {
    name: 'EMAIL',
    async send({ to, subject, body }) {
      const info = await transport.sendMail({ from: config.EMAIL_FROM, to, subject, text: body });
      if (!config.SMTP_HOST) logger.info({ channel: 'EMAIL' }, 'SMTP not configured, email logged only');
      return { providerMessageId: info.messageId };
    },
  };
}
