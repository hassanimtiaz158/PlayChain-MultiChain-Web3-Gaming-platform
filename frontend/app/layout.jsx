import "./globals.css";
import WagmiProviders from "@/lib/wagmi/provider";
import ReactQueryProviders from "@/lib/react-query/providers";
import AuthProvider from "@/lib/auth/AuthProvider";
import StyledComponentsRegistry from "@/lib/styled-components/registry";

export const metadata = {
  title: "PlayChain",
  description: "PlayChain multichain Web3 game on BNB Smart Chain and Ethereum",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="bg-black text-white h-[100dvh]">
        <WagmiProviders>
          <ReactQueryProviders>
            <AuthProvider>
              <StyledComponentsRegistry>{children}</StyledComponentsRegistry>
            </AuthProvider>
          </ReactQueryProviders>
        </WagmiProviders>
      </body>
    </html>
  );
}
