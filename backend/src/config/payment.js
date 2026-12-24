const Stripe = require('stripe');

let stripeClient;

function getStripeClient() {
    if (!process.env.STRIPE_SECRET_KEY) {
        throw new Error('La variable STRIPE_SECRET_KEY doit être configurée pour activer les paiements.');
    }
    if (!stripeClient) stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
    return stripeClient;
}

module.exports = { getStripeClient };