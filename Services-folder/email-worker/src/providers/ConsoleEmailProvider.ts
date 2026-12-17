import { EmailProvider } from './EmailProvider';

export class ConsoleEmailProvider implements EmailProvider {
    async sendEmail(to: string, subject: string, html: string): Promise<void> {
        console.log(`\n--- MOCK EMAIL ---`);
        console.log(`To:      ${to}`);
        console.log(`Subject: ${subject}`);
        console.log(`Body:    ${html}`);
        console.log(`------------------\n`);
    }
}
