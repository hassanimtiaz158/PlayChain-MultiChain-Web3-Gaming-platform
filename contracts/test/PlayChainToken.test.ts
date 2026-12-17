import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

describe("PlayChainToken", () => {
  it("mints, burns, pauses and enforces the bridge role", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);

    assert.equal(await token.read.name(), "WHITE");
    assert.equal(await token.read.symbol(), "$WHITE");
    assert.equal(await token.read.decimals(), 18);

    const bridgeRole = await token.read.BRIDGE_ROLE();

    await assert.rejects(
      token.write.mint([player.account.address, 100n], {
        account: player.account,
      }),
    );

    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 1_000n]);
    assert.equal(await token.read.balanceOf([player.account.address]), 1_000n);

    await token.write.pause();
    await assert.rejects(token.write.mint([player.account.address, 1n]));
    await token.write.unpause();

    await token.write.approve([admin.account.address, 400n], {
      account: player.account,
    });
    await token.write.burnFrom([player.account.address, 400n]);
    assert.equal(await token.read.balanceOf([player.account.address]), 600n);
    assert.equal(await token.read.totalSupply(), 600n);
  });

  it("supports transfers, approvals and rejects invalid transfers", async () => {
    const { viem } = await network.create();
    const [admin, player, spender] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 1_000n]);
    await token.write.mint([spender.account.address, 100n]);

    await token.write.transfer([spender.account.address, 100n], {
      account: player.account,
    });
    assert.equal(await token.read.balanceOf([spender.account.address]), 200n);

    await token.write.approve([admin.account.address, 50n], {
      account: spender.account,
    });
    await token.write.transferFrom(
      [spender.account.address, admin.account.address, 50n],
      { account: admin.account },
    );
    assert.equal(await token.read.balanceOf([admin.account.address]), 50n);

    await assert.rejects(
      token.write.transfer([spender.account.address, 10_000n], {
        account: player.account,
      }),
    );
    await assert.rejects(
      token.write.transferFrom(
        [spender.account.address, admin.account.address, 200n],
        { account: admin.account },
      ),
    );
  });
});
