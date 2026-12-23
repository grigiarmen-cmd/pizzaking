import React, { createContext, useState, useContext, useEffect } from 'react';

const CartContext = createContext();

export function useCart() {
  return useContext(CartContext);
}

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState([]);
  const [isClosedOverlayVisible, setIsClosedOverlayVisible] = useState(() => {
    const now = new Date();
    return now.getMonth() === 11 && (now.getDate() === 24 || now.getDate() === 31);
  });

  // Load from local storage if needed, but keeping it simple for now
  
  const addToCart = (item) => {
    // Bestellstopp am 24.12. & 31.12. (nur Pizzen telefonisch) oder ab 21:45 Uhr bis morgens 11:00 Uhr
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const isHolidayPhoneOnly = now.getMonth() === 11 && (now.getDate() === 24 || now.getDate() === 31);
    
    const isClosed = isHolidayPhoneOnly || (hours === 21 && minutes >= 45) || hours >= 22 || hours < 11;
    if (isClosed) {
      setIsClosedOverlayVisible(true);
      return;
    }

    setCartItems(prevItems => {
      const existing = prevItems.find(i => i.id === item.id);
      if (existing) {
        return prevItems.map(i => 
          i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prevItems, { ...item, quantity: 1 }];
    });
  };

  const removeFromCart = (id) => {
    setCartItems(prevItems => prevItems.filter(i => i.id !== id));
  };

  const updateQuantity = (id, quantity) => {
    if (quantity <= 0) {
      removeFromCart(id);
      return;
    }
    setCartItems(prevItems => 
      prevItems.map(i => i.id === id ? { ...i, quantity } : i)
    );
  };

  const clearCart = () => setCartItems([]);

  const cartTotal = cartItems.reduce((total, item) => total + (item.price * item.quantity), 0);
  const cartCount = cartItems.reduce((count, item) => count + item.quantity, 0);

  return (
    <CartContext.Provider value={{
      cartItems,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      cartTotal,
      cartCount,
      isClosedOverlayVisible,
      setIsClosedOverlayVisible
    }}>
      {children}
    </CartContext.Provider>
  );
}
