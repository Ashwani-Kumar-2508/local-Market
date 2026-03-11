# Local Shop Marketplace API Documentation

Base URL: `http://localhost:5000/api`

## Authentication
All protected routes require a Firebase ID Token in the `Authorization` header:
`Authorization: Bearer <ID_TOKEN>`

### 1. Sync User
- **URL:** `/auth/sync`
- **Method:** `POST`
- **Body:** `{ firebaseId, email, name, role }`
- **Description:** Syncs Firebase user with local MongoDB user.

## Shops
### 1. Get All Shops
- **URL:** `/shops`
- **Method:** `GET`
- **Query Params:** `lat`, `lng`, `radius` (optional for location filter)
- **Description:** Returns list of shops.

### 2. Get Shop by ID
- **URL:** `/shops/:id`
- **Method:** `GET`

### 3. Register Shop
- **URL:** `/shops`
- **Method:** `POST`
- **Description:** (Shop Owner only) Creates a new shop.

## Products
### 1. Get Shop Products
- **URL:** `/products/shop/:shopId`
- **Method:** `GET`

### 2. Add Product
- **URL:** `/products`
- **Method:** `POST`
- **Description:** (Shop Owner only) Adds product to their shop.

## Cart
### 1. Get Cart
- **URL:** `/cart`
- **Method:** `GET`

### 2. Add to Cart
- **URL:** `/cart`
- **Method:** `POST`
- **Body:** `{ productId, quantity }`

## Orders
### 1. Create Order
- **URL:** `/orders`
- **Method:** `POST`
- **Body:** `{ shopId, items, totalAmount, shippingAddress, paymentMethodId }`
- **Description:** Placed order using Stripe.

### 2. Get My Orders
- **URL:** `/orders/myorders`
- **Method:** `GET`
- **Description:** Returns customer order history.
