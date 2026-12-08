export const STORE_CURRENCY = "INR";

/**
 * Fictional internal store product catalog. All prices are in INR.
 */
export const STORE_PRODUCTS = Object.freeze([
  Object.freeze({
    id: 1,
    name: "Lenovo IdeaPad",
    category: "laptop",
    price: 45000,
    stock: 8,
    ram: "8GB",
  }),
  Object.freeze({
    id: 2,
    name: "ASUS Vivobook",
    category: "laptop",
    price: 55000,
    stock: 5,
    ram: "16GB",
  }),
  Object.freeze({
    id: 3,
    name: "MacBook Air",
    category: "laptop",
    price: 90000,
    stock: 3,
    ram: "16GB",
  }),
  Object.freeze({
    id: 4,
    name: "Dell Inspiron",
    category: "laptop",
    price: 60000,
    stock: 0,
    ram: "16GB",
  }),
  Object.freeze({
    id: 5,
    name: "Logitech Mouse",
    category: "accessories",
    price: 1500,
    stock: 20,
  }),
  Object.freeze({
    id: 6,
    name: "Mechanical Keyboard",
    category: "accessories",
    price: 3500,
    stock: 12,
  }),
]);
