// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TicketsFeeVault} from "../src/TicketsFeeVault.sol";
import {Tickets} from "../src/Tickets.sol";

interface IJointly {
    function create(string calldata name, address[] calldata members, uint8 threshold) external returns (address);
}

interface IJointWallet {
    function proposeCall(address to, uint256 value, bytes calldata data, uint256 life, string calldata note)
        external
        returns (uint256);
    function approve(uint256 id, bool run) external;
}

/// On a fork of Elysium: a live 2-of-3 Jointly shared wallet organises a HYPE event (through its own proposals),
/// names a door wallet, sells tickets, and is paid after the event; a $ROOM event is cancelled and its holders take
/// their coins back. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract TicketsFork -vv
contract TicketsForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    IJointly constant JOINTLY = IJointly(0x89D9d5288fD0e095cc9785a5B93DA0FCA05725B7);

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function _run(IJointWallet w, address a, address b, address to, bytes memory data) internal {
        vm.prank(a);
        uint256 id = w.proposeCall(to, 0, data, 1 days, "");
        vm.prank(b);
        w.approve(id, true);
    }

    function _in(address token, uint128 price) internal view returns (Tickets.EventInput memory e) {
        e.token = token;
        e.price = price;
        e.capacity = 50;
        e.salesEnd = uint40(block.timestamp + 2 days);
        e.startsAt = uint40(block.timestamp + 3 days);
        e.endsAt = uint40(block.timestamp + 3 days + 6 hours);
        e.title = "Club night";
        e.place = "The club house";
    }

    function test_tickets() public {
        TicketsFeeVault vault = new TicketsFeeVault(address(this), makeAddr("treasury"));
        Tickets tk = new Tickets(address(this), payable(address(vault)), 50);

        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (makeAddr("a"), makeAddr("b"), makeAddr("c"));
        IJointWallet w = IJointWallet(JOINTLY.create("Club", m, 2));
        Tickets.EventInput memory e = _in(address(0), 2 ether);
        _run(w, m[0], m[1], address(tk), abi.encodeCall(Tickets.create, (e)));
        assertEq(tk.getEvent(0).organiser, address(w));
        address door = makeAddr("door");
        _run(w, m[1], m[2], address(tk), abi.encodeCall(Tickets.setDoor, (0, door, true)));

        address ben = makeAddr("ben");
        vm.deal(ben, 20 ether);
        vm.prank(ben);
        uint256 t = tk.buy{value: 10 ether}(0, 5);
        vm.warp(e.startsAt);
        for (uint256 i; i < 4; ++i) {
            vm.prank(door);
            tk.checkIn(t + i);
        }
        vm.warp(uint256(e.endsAt) + 2 days);
        tk.close(0);
        assertEq(address(w).balance, 9.95 ether);
        assertEq(address(vault).balance, 0.05 ether);
        assertEq(tk.owed(address(w), address(0)), 0);
        console2.log("shared wallet got (HYPE e18):", address(w).balance);

        // A $ROOM event, cancelled: both holders take their coins back.
        address ana = makeAddr("ana");
        vm.prank(ana);
        uint256 rid = tk.create(_in(ROOM, 100_000 ether));
        address[2] memory who = [makeAddr("h1"), makeAddr("h2")];
        uint256[2] memory first;
        for (uint256 i; i < 2; ++i) {
            deal(ROOM, who[i], 200_000 ether);
            vm.startPrank(who[i]);
            IERC20(ROOM).approve(address(tk), type(uint256).max);
            first[i] = tk.buy(rid, 2);
            vm.stopPrank();
        }
        vm.prank(ana);
        tk.cancel(rid);
        for (uint256 i; i < 2; ++i) {
            uint256[] memory ids = new uint256[](2);
            (ids[0], ids[1]) = (first[i], first[i] + 1);
            vm.prank(who[i]);
            tk.refund(ids);
            assertEq(IERC20(ROOM).balanceOf(who[i]), 200_000 ether);
        }
        assertEq(IERC20(ROOM).balanceOf(address(tk)), 0);
        assertEq(address(tk).balance, 0);
    }
}
