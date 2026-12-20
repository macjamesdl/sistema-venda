import React, { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSales } from '../context/SalesContext';
import { StorefrontView, StorefrontAdminContext } from './StorefrontView';

export const AdminStorefrontView: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const {
    products,
    orders,
    updateProduct,
    reserveNextOrderNumber,
    getNextOrderNumber,
    addOrder,
  } = useSales();

  const adminContext = useMemo<StorefrontAdminContext>(
    () => ({
      products,
      orders,
      user,
      isAdmin,
      updateProduct,
      reserveNextOrderNumber,
      getNextOrderNumber,
      addOrder,
    }),
    [
      products,
      orders,
      user,
      isAdmin,
      updateProduct,
      reserveNextOrderNumber,
      getNextOrderNumber,
      addOrder,
    ]
  );

  return <StorefrontView adminContext={adminContext} />;
};
