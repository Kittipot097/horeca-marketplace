import { Link, NavLink, Route, Routes } from "react-router";
import { useCart } from "./cart";
import { CartPage } from "./pages/CartPage";
import { OrderPage } from "./pages/OrderPage";
import { OrdersPage } from "./pages/OrdersPage";
import { SellerPage } from "./pages/SellerPage";
import { ShopPage } from "./pages/ShopPage";
import { Page } from "./ui";
import { WakeUpNotice } from "./WakeUpNotice";

export function App() {
  const { items } = useCart();
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="site">
        <Link className="brand" to="/">HoReCa Marketplace</Link>
        <nav aria-label="Main">
          <NavLink to="/" end>Shop</NavLink>
          <NavLink to="/cart">Cart ({items.length})</NavLink>
          <NavLink to="/orders">Orders</NavLink>
          <NavLink to="/seller">Seller desk</NavLink>
        </nav>
      </header>
      <WakeUpNotice />
      <Routes>
        <Route path="/" element={<ShopPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/orders/:id" element={<OrderPage />} />
        <Route path="/seller" element={<SellerPage />} />
        <Route path="*" element={<Page title="Page not found"><Link to="/">Go to the shop</Link></Page>} />
      </Routes>
      <footer className="site">Practice project with made-up sellers and prices. Nothing is sold or charged.</footer>
    </>
  );
}
