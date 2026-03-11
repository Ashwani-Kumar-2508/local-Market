const nodemailer = require('nodemailer');

const sendEmail = async (options) => {
    try {
        // Create a test account if you don't have real credentials
        // Usually you'd use process.env.EMAIL_USER and process.env.EMAIL_PASS
        
        let transporter = nodemailer.createTransport({
            host: "smtp.ethereal.email",
            port: 587,
            secure: false, // true for 465, false for other ports
            auth: {
                user: process.env.EMAIL_USER || 'ethereal_user_placeholder', 
                pass: process.env.EMAIL_PASS || 'ethereal_pass_placeholder',
            },
        });

        // Using ethereal for dev testing so no actual emails spam out right now
        // But the logic is production-ready if you add real SMTP creds
        if (!process.env.EMAIL_USER) {
            const testAccount = await nodemailer.createTestAccount();
            transporter = nodemailer.createTransport({
                host: "smtp.ethereal.email",
                port: 587,
                secure: false, 
                auth: {
                    user: testAccount.user, 
                    pass: testAccount.pass, 
                },
            });
        }

        const message = {
            from: `${process.env.FROM_NAME || 'LocalShop Marketplace'} <${process.env.FROM_EMAIL || 'noreply@localshop.com'}>`,
            to: options.email,
            subject: options.subject,
            html: options.html
        };

        const info = await transporter.sendMail(message);

        console.log('Message sent: %s', info.messageId);
        // If testing with Ethereal, log the preview URL
        if (!process.env.EMAIL_USER) {
            console.log('Preview URL: %s', nodemailer.getTestMessageUrl(info));
        }
    } catch (error) {
        console.error('Email could not be sent', error);
    }
};

module.exports = sendEmail;
