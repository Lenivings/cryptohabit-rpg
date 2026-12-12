import { connectorsForWallets } from '@rainbow-me/rainbowkit'
import { metaMaskWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets'
import { createConfig, http } from 'wagmi'
import { hardhat, sepolia } from 'wagmi/chains'

const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID?.trim()

// подключение через WalletConnect при наличии идентификатора проекта
const connectors = projectId
  ? connectorsForWallets(
      [{ groupName: 'Кошельки', wallets: [metaMaskWallet, walletConnectWallet] }],
      { appName: 'CryptoHabitRPG', projectId },
    )
  : []

export const wagmiConfig = createConfig({
  connectors,
  // Sepolia идет первой, пока локальная сеть Hardhat не поднята
  chains: [sepolia, hardhat],
  transports: {
    [sepolia.id]: http(),
    [hardhat.id]: http(),
  },
})
