/**
 * Authoritative backend pricing service.
 * All currency math uses integer minor units (paise for INR).
 *
 * Demo Pricing Policy (explicitly documented):
 * - Currency: INR (`inr`)
 * - Tax rate: 0 bps (0%) unless `CHECKOUT_TAX_RATE_BPS` is explicitly configured
 * - Delivery fee: 0 paise unless `CHECKOUT_DELIVERY_FEE_PAISE` is explicitly configured
 * - Discounts: 0 paise unless `CHECKOUT_DISCOUNT_BPS` is explicitly configured
 * No unconfigured taxes or fees are silently added.
 */

const CURRENCY = 'inr';

const parseNonNegativeInt = (raw, fallback = 0) => {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) return fallback;
    return n;
};

const getPricingPolicy = (overrides = {}) => {
    const taxRateBps = overrides.taxRateBps !== undefined
        ? parseNonNegativeInt(overrides.taxRateBps, 0)
        : parseNonNegativeInt(process.env.CHECKOUT_TAX_RATE_BPS, 0);
    const deliveryFeePerShopPaise = overrides.deliveryFeePerShopPaise !== undefined
        ? parseNonNegativeInt(overrides.deliveryFeePerShopPaise, 0)
        : parseNonNegativeInt(process.env.CHECKOUT_DELIVERY_FEE_PAISE, 0);
    const discountBps = overrides.discountBps !== undefined
        ? parseNonNegativeInt(overrides.discountBps, 0)
        : parseNonNegativeInt(process.env.CHECKOUT_DISCOUNT_BPS, 0);

    const hasConfiguredCharges = taxRateBps > 0 || deliveryFeePerShopPaise > 0 || discountBps > 0;
    const policyMode = hasConfiguredCharges ? 'configured-policy' : 'demo-no-tax-no-delivery-fee';
    const policyDescription = hasConfiguredCharges
        ? `Configured pricing policy (tax: ${(taxRateBps / 100).toFixed(2)}%, delivery per shop: ₹${(deliveryFeePerShopPaise / 100).toFixed(2)}, discount: ${(discountBps / 100).toFixed(2)}%).`
        : 'Demo pricing policy: ₹0 tax and ₹0 delivery charges configured; totals reflect catalog item prices only.';

    return {
        currency: CURRENCY,
        policyMode,
        policyDescription,
        taxRateBps,
        deliveryFeePerShopPaise,
        discountBps,
    };
};

const toPaise = (rupees) => {
    const num = Number(rupees);
    if (!Number.isFinite(num) || num < 0) {
        throw new Error(`Invalid monetary amount: ${rupees}`);
    }
    return Math.round(num * 100);
};

const fromPaise = (paise) => Number((Number(paise || 0) / 100).toFixed(2));

/**
 * Calculate authoritative multi-shop pricing from persisted Product & Shop records.
 * Never trusts any client-supplied price or total.
 */
const calculateCheckoutQuote = (cartItems, policyOverrides = {}) => {
    const policy = getPricingPolicy(policyOverrides);
    const shopGroupsMap = new Map();

    for (const entry of cartItems) {
        const product = entry.product;
        const quantity = entry.quantity;
        if (!product || !product.shop) {
            throw new Error('Cart item is missing populated product or shop');
        }
        if (!Number.isInteger(quantity) || quantity < 1) {
            throw new Error(`Invalid quantity for product ${product.name || product._id}`);
        }

        const shopObj = product.shop;
        const shopId = String(shopObj._id || shopObj);
        const shopName = shopObj.name || 'Local Shop';

        const unitPricePaise = toPaise(product.price);
        const lineTotalPaise = unitPricePaise * quantity;

        if (!shopGroupsMap.has(shopId)) {
            shopGroupsMap.set(shopId, {
                shop: shopObj._id || shopObj,
                shopId,
                shopName,
                shopCategory: shopObj.category || '',
                items: [],
                subtotalPaise: 0,
            });
        }

        const group = shopGroupsMap.get(shopId);
        group.items.push({
            product: product._id,
            shop: shopObj._id || shopObj,
            name: product.name,
            image: product.image || '',
            category: product.category || '',
            stock: product.stock,
            quantity,
            unitPricePaise,
            unitPrice: fromPaise(unitPricePaise),
            lineTotalPaise,
            lineTotal: fromPaise(lineTotalPaise),
        });
        group.subtotalPaise += lineTotalPaise;
    }

    const shopBreakdowns = [];
    let subtotalPaise = 0;
    let discountPaise = 0;
    let deliveryFeePaise = 0;
    let taxPaise = 0;
    let totalPaise = 0;

    for (const group of shopGroupsMap.values()) {
        const groupDiscountPaise = Math.round((group.subtotalPaise * policy.discountBps) / 10000);
        const discountedSubtotal = Math.max(0, group.subtotalPaise - groupDiscountPaise);
        const groupDeliveryFeePaise = policy.deliveryFeePerShopPaise;
        const groupTaxPaise = Math.round((discountedSubtotal * policy.taxRateBps) / 10000);
        const groupTotalPaise = discountedSubtotal + groupDeliveryFeePaise + groupTaxPaise;

        shopBreakdowns.push({
            shop: group.shop,
            shopId: group.shopId,
            shopName: group.shopName,
            shopCategory: group.shopCategory,
            items: group.items,
            subtotalPaise: group.subtotalPaise,
            discountPaise: groupDiscountPaise,
            deliveryFeePaise: groupDeliveryFeePaise,
            taxPaise: groupTaxPaise,
            totalPaise: groupTotalPaise,
            subtotal: fromPaise(group.subtotalPaise),
            discount: fromPaise(groupDiscountPaise),
            deliveryFee: fromPaise(groupDeliveryFeePaise),
            tax: fromPaise(groupTaxPaise),
            total: fromPaise(groupTotalPaise),
        });

        subtotalPaise += group.subtotalPaise;
        discountPaise += groupDiscountPaise;
        deliveryFeePaise += groupDeliveryFeePaise;
        taxPaise += groupTaxPaise;
        totalPaise += groupTotalPaise;
    }

    return {
        currency: policy.currency,
        policyMode: policy.policyMode,
        policyDescription: policy.policyDescription,
        taxRateBps: policy.taxRateBps,
        subtotalPaise,
        discountPaise,
        deliveryFeePaise,
        taxPaise,
        totalPaise,
        subtotal: fromPaise(subtotalPaise),
        discount: fromPaise(discountPaise),
        deliveryFee: fromPaise(deliveryFeePaise),
        tax: fromPaise(taxPaise),
        total: fromPaise(totalPaise),
        shopBreakdowns,
    };
};

module.exports = {
    CURRENCY,
    getPricingPolicy,
    toPaise,
    fromPaise,
    calculateCheckoutQuote,
};
