import "dotenv/config";
import { http, createPublicClient, encodeFunctionData } from "viem";
import { base } from "viem/chains";
import { createSmartAccountClient } from "permissionless";
import {
  privateKeyToSimpleSmartAccount,
  toSimpleSmartAccount,
} from "permissionless/accounts";
import { createPimlicoClient } from "permissionless/clients/pimlico";
import { createWalletClient, publicActions } from "viem";

// 2. Retrieve secrets from .env
// Highlight: environment variables for paymaster, private keys
const rpcUrl = process.env.PAYMASTER_RPC_URL; // highlight
const firstPrivateKey = process.env.PRIVATE_KEY_1; // highlight
const secondPrivateKey = process.env.PRIVATE_KEY_2; // highlight

// 3. Declare Base addresses (entrypoint & factory)
const baseEntryPoint = "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789";
const baseFactoryAddress = "0x15Ba39375ee2Ab563E8873C8390be6f2E2F50232";

// 4. Create a public client for Base
const publicClient = createPublicClient({
  chain: base,
  transport: http(rpcUrl),
});

// 5. Setup Paymaster client
const cloudPaymaster = createPimlicoClient({
  chain: base,
  transport: http(rpcUrl),
  entryPoint: baseEntryPoint,
});

// 6. Create Smart Accounts from the private keys
async function initSmartAccounts() {
  const simpleAccount = await privateKeyToSimpleSmartAccount(publicClient, {
    privateKey: firstPrivateKey,
    factoryAddress: baseFactoryAddress,
    entryPoint: baseEntryPoint,
  });

  const simpleAccount2 = await privateKeyToSimpleSmartAccount(publicClient, {
    privateKey: secondPrivateKey,
    factoryAddress: baseFactoryAddress,
    entryPoint: baseEntryPoint,
  });

  // 7. Create SmartAccountClient for each
  const smartAccountClient = createSmartAccountClient({
    account: simpleAccount,
    chain: base,
    bundlerTransport: http(rpcUrl),
    middleware: {
      sponsorUserOperation: cloudPaymaster.sponsorUserOperation,
    },
  });

  const smartAccountClient2 = createSmartAccountClient({
    account: simpleAccount2,
    chain: base,
    bundlerTransport: http(rpcUrl),
    middleware: {
      sponsorUserOperation: cloudPaymaster.sponsorUserOperation,
    },
  });

  return { smartAccountClient, smartAccountClient2 };
}

// 8. ABI for the NFT contract
const nftAbi = [
  {
    inputs: [{ internalType: "address", name: "token", type: "address" }],
    stateMutability: "nonpayable",
    type: "constructor",
  },
  {
    inputs: [{ internalType: "uint256", name: "phone", type: "uint256" }],
    name: "getBalance",
    outputs: [{ internalType: "uint256", name: "", type: "uint256" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [
      { internalType: "address", name: "acct", type: "address" },
      { internalType: "uint256", name: "phone", type: "uint256" },
    ],
    name: "getDelegateBalance",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    inputs: [],
    name: "owner",
    outputs: [{ internalType: "address", name: "", type: "address" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [{ internalType: "uint256", name: "", type: "uint256" }],
    name: "phoneBalances",
    outputs: [{ internalType: "uint256", name: "", type: "uint256" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [],
    name: "tokenaddress",
    outputs: [{ internalType: "address", name: "", type: "address" }],
    stateMutability: "view",
    type: "function",
  },
  {
    inputs: [
      { internalType: "uint256", name: "phone", type: "uint256" },
      { internalType: "uint256", name: "amount", type: "uint256" },
    ],
    name: "topUp",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
];

// 9. Example function to send a transaction from a given SmartAccountClient
async function sendTransaction(client, recipientAddress, amount) {
  try {
    const callData = encodeFunctionData({
      abi: nftAbi,
      functionName: "topUp",
      args: [recipientAddress, amount], // highlight: specify who gets the minted NFT
    });

    const txHash = await client.sendTransaction({
      account: client.account,
      to: "0x60989a8302e5ffd235fca0be65e3716414f46ec0374d793706cf099f50add1e1", // my custom address
      data: callData,
      value: 0n,
    });

    console.log(
      `✅ Transaction successfully sponsored for ${client.account.address}`
    );
    console.log(`🔍 View on BaseScan: https://basescan.org/tx/${txHash}`);
  } catch (error) {
    console.error("Transaction failed:", error);
  }
}

import { privateKeyToAccount } from "viem/accounts";

// 10. Main flow: init accounts, send transactions
(async () => {
  const { smartAccountClient, smartAccountClient2 } = await initSmartAccounts();

  // Create a wallet client for the EOA
  const walletClient = createWalletClient({
    account: privateKeyToAccount(firstPrivateKey), // EOA is the contract deployer
    chain: base,
    transport: http(rpcUrl),
  }).extend(publicActions);

  // Fund the contract from the EOA
  await topUpFromEOA(walletClient, 12345, 100000n);

  // Read the initial balance
  await readBalance(publicClient, 12345);

  // The first smart account sends a transaction
  await sendTransaction(smartAccountClient, 12345, 100n);

  // Read the balance again to see the change
  await readBalance(publicClient, 12345);

  // The second smart account also sends a transaction
  await sendTransaction(smartAccountClient2, 12345, 50n);

  // Final balance check
  await readBalance(publicClient, 12345);

  // Verify the contract owner
  await getOwner(publicClient);
})();

// 11. Function to top up from an EOA
async function topUpFromEOA(walletClient, phone, amount) {
  try {
    const txHash = await walletClient.writeContract({
      address:
        "0x60989a8302e5ffd235fca0be65e3716414f46ec0374d793706cf099f50add1e1",
      abi: nftAbi,
      functionName: "topUp",
      args: [phone, amount],
    });
    console.log(`✅ Topped up ${phone} with ${amount} from EOA.`);
    console.log(`🔍 View on BaseScan: https://basescan.org/tx/${txHash}`);
  } catch (error) {
    console.error("EOA top-up failed:", error);
  }
}

// 12. Function to read balance
async function readBalance(client, phone) {
  try {
    const balance = await client.readContract({
      address:
        "0x60989a8302e5ffd235fca0be65e3716414f46ec0374d793706cf099f50add1e1",
      abi: nftAbi,
      functionName: "getBalance",
      args: [phone],
    });
    console.log(`📞 Balance for phone ${phone}: ${balance}`);
  } catch (error) {
    console.error("Failed to read balance:", error);
  }
}

// 13. Function to get owner
async function getOwner(client) {
  try {
    const owner = await client.readContract({
      address:
        "0x60989a8302e5ffd235fca0be65e3716414f46ec0374d793706cf099f50add1e1",
      abi: nftAbi,
      functionName: "owner",
    });
    console.log(`👑 Contract owner: ${owner}`);
  } catch (error) {
    console.error("Failed to get owner:", error);
  }
}
