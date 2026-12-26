/**
 * ============================================================================
 * PATTERN : STRATEGY  (EmailService = Strategy; Mailjet/Console = ConcreteStrategies)
 * LAYER   : Infrastructure
 *
 * Sends transactional email (invitations). MailjetEmailService talks to the
 * Mailjet v3.1 REST API with plain fetch (no SDK). ConsoleEmailService is the
 * zero-setup fallback: it does NOT deliver anything and never logs message
 * bodies (they contain single-use links), so the administrator shares the link
 * shown in the UI instead.
 * ============================================================================
 */
import { ServiceUnavailableError } from "../domain/errors";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailService {
  readonly delivers: boolean;
  send(message: EmailMessage): Promise<void>;
}

export class ConsoleEmailService implements EmailService {
  readonly delivers = false;
  async send(message: EmailMessage): Promise<void> {
    console.log(`[webcraft] email not sent (Mailjet is not configured): "${message.subject}" for ${message.to}`);
  }
}

export interface MailjetSettings { apiKey: string; apiSecret: string; senderEmail: string; senderName: string }

export class MailjetEmailService implements EmailService {
  readonly delivers = true;

  constructor(private readonly settings: MailjetSettings, private readonly fetchImpl: typeof fetch = fetch) {}

  async send(message: EmailMessage): Promise<void> {
    const { apiKey, apiSecret, senderEmail, senderName } = this.settings;
    let response: Response;
    try {
      response = await this.fetchImpl("https://api.mailjet.com/v3.1/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`,
        },
        body: JSON.stringify({
          Messages: [{
            From: { Email: senderEmail, Name: senderName },
            To: [{ Email: message.to }],
            Subject: message.subject,
            TextPart: message.text,
            HTMLPart: message.html,
          }],
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ServiceUnavailableError("The email service could not be reached.");
    }
    if (!response.ok) throw new ServiceUnavailableError(`The email service rejected the message (HTTP ${response.status}).`);
  }
}
