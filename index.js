
import 'dotenv/config';
import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

const FROM = 'Slafurry Studios <hello@slafurrystudios.com>';
const TO = 'gamer@gmail.com';

async function sendReply() {
  try {
    console.log('Sending reply to Claudex 2.0...');

    const { data, error } = await resend.emails.send({
      from: FROM,
      to: [TO],
      subject: 'Re: Hello',

      text: `Hello!

Thanks for reaching out to Slafurry Studios!

How can we help you today?

Best regards,
Muhammad Zaini
Slafurry Studios`,

      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6;">
          <p>Hello!</p>

          <p>Thanks for reaching out to Slafurry Studios!</p>

          <p>How can we help you today?</p>

          <p>
            Best regards,<br>
            <strong>Muhammad Zaini</strong><br>
            Slafurry Studios
          </p>
        </div>
      `,
    });

    if (error) {
      throw new Error(JSON.stringify(error));
    }

    console.log('Email sent successfully!');
    console.log('Email ID:', data.id);

  } catch (error) {
    console.error('Failed to send email:', error.message);
    process.exitCode = 1;
  }
}

sendReply();
