// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {TicketsFeeVault} from "../src/TicketsFeeVault.sol";
import {Tickets} from "../src/Tickets.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Keeps 1% of every transfer.
contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 tax = value / 100;
            super._update(from, address(0xdead), tax);
            value -= tax;
        }
        super._update(from, to, value);
    }
}

/// A wallet that is a contract: it can refuse HYPE, or burn all the gas it's given.
contract Wallet {
    uint256 public mode; // 0 accept, 1 refuse, 2 burn gas

    function setMode(uint256 m) external {
        mode = m;
    }

    function exec(address to, uint256 value, bytes calldata data) external payable returns (bytes memory) {
        (bool ok, bytes memory ret) = to.call{value: value}(data);
        require(ok, "call failed");
        return ret;
    }

    receive() external payable {
        if (mode == 1) revert("no");
        if (mode == 2) {
            while (true) {}
        }
    }
}

contract TicketsTest is Test {
    TicketsFeeVault vault;
    Tickets tx_;
    Coin coin;

    address owner = makeAddr("owner");
    address org = makeAddr("org");
    address door = makeAddr("door");
    address ben = makeAddr("ben");
    address cai = makeAddr("cai");
    address dee = makeAddr("dee");
    address stranger = makeAddr("stranger");

    uint40 t0;

    function setUp() public {
        vault = new TicketsFeeVault(owner, makeAddr("treasury"));
        tx_ = new Tickets(owner, payable(address(vault)), 50);
        coin = new Coin();
        vm.deal(ben, 1000 ether);
        vm.deal(cai, 1000 ether);
        vm.deal(dee, 1000 ether);
        vm.deal(stranger, 1000 ether);
        t0 = uint40(block.timestamp);
    }

    function _in() internal view returns (Tickets.EventInput memory e) {
        e.token = address(0);
        e.price = 1 ether;
        e.capacity = 4;
        e.perWallet = 2;
        e.salesEnd = t0 + 5 days;
        e.startsAt = t0 + 6 days;
        e.endsAt = t0 + 6 days + 4 hours;
        e.title = "Elysium meetup";
        e.place = "Lisbon";
        e.about = "Talks and drinks";
    }

    function _make(Tickets.EventInput memory e) internal returns (uint256 id) {
        vm.prank(org);
        id = tx_.create(e);
    }

    function _buy(uint256 id, address who, uint256 n) internal returns (uint256 first) {
        uint256 price = tx_.getEvent(id).price;
        vm.prank(who);
        first = tx_.buy{value: price * n}(id, n);
    }

    function _ids(uint256 a) internal pure returns (uint256[] memory x) {
        x = new uint256[](1);
        x[0] = a;
    }

    function _ids(uint256 a, uint256 b) internal pure returns (uint256[] memory x) {
        x = new uint256[](2);
        (x[0], x[1]) = (a, b);
    }

    function test_sellCheckInAndPay() public {
        uint256 id = _make(_in());
        uint256 b = _buy(id, ben, 2);
        uint256 c = _buy(id, cai, 1);
        assertEq(b, 0);
        assertEq(c, 2);
        assertEq(address(tx_).balance, 3 ether);
        // The wallet limit, the organiser, the money sent and capacity.
        vm.prank(ben);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.buy{value: 1 ether}(id, 1);
        vm.deal(org, 10 ether);
        vm.prank(org);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.buy{value: 1 ether}(id, 1);
        vm.prank(dee);
        vm.expectRevert(Tickets.BadAmount.selector);
        tx_.buy{value: 0.5 ether}(id, 1);
        vm.prank(dee);
        vm.expectRevert(Tickets.SoldOut.selector);
        tx_.buy{value: 2 ether}(id, 2);
        vm.prank(dee);
        vm.expectRevert(Tickets.BadAmount.selector);
        tx_.buy(id, 0);
        _buy(id, dee, 1);
        Tickets.Event memory v = tx_.getEvent(id);
        assertEq(v.sold, 4);
        assertEq(v.funds, 4 ether);
        assertEq(tx_.boughtBy(id, ben), 2);
        assertEq(tx_.ticketsOf(cai)[0], 2);
        assertEq(tx_.eventTickets(id, 1, 10).length, 3);
        assertEq(tx_.organisedBy(org)[0], id);

        // Sales close.
        vm.warp(v.salesEnd);
        vm.prank(stranger);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.buy{value: 1 ether}(id, 1);

        // The door: only the organiser and named wallets, from 12 hours before the start.
        vm.prank(stranger);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.setDoor(id, door, true);
        vm.prank(org);
        tx_.setDoor(id, door, true);
        vm.warp(v.startsAt - 12 hours - 1);
        vm.prank(door);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.checkIn(b);
        vm.warp(v.startsAt - 12 hours);
        vm.prank(door);
        tx_.checkIn(b);
        vm.prank(door);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.checkIn(b);
        vm.prank(stranger);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.checkIn(c);
        vm.prank(org);
        tx_.checkIn(c);
        vm.prank(org);
        tx_.setDoor(id, door, false);
        vm.prank(door);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.checkIn(b + 1);
        vm.warp(v.endsAt);
        vm.prank(org);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.checkIn(b + 1);
        assertEq(tx_.getEvent(id).checkedIn, 2);

        // Paid once the report window is over; anyone can do it.
        vm.warp(uint256(v.endsAt) + 2 days - 1);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.close(id);
        vm.warp(uint256(v.endsAt) + 2 days);
        vm.prank(stranger);
        tx_.close(id);
        assertEq(org.balance, 10 ether + 3.98 ether);
        assertEq(address(vault).balance, 0.02 ether);
        assertEq(address(tx_).balance, 0);
        v = tx_.getEvent(id);
        assertEq(uint8(v.state), uint8(Tickets.State.Paid));
        assertEq(v.funds, 0);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.close(id);
        vm.prank(dee);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.refund(_ids(3));
    }

    function test_giveAndResellAtFaceValueAtMost() public {
        uint256 id = _make(_in());
        uint256 t = _buy(id, ben, 1);
        vm.prank(cai);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.list(t, 1 ether);
        vm.prank(ben);
        vm.expectRevert(Tickets.BadAmount.selector);
        tx_.list(t, 1 ether + 1);
        vm.prank(ben);
        tx_.list(t, 0.8 ether);
        // Not at the wrong price, not by the seller or the organiser.
        vm.prank(cai);
        vm.expectRevert(Tickets.BadAmount.selector);
        tx_.buyListed{value: 1 ether}(t);
        vm.deal(org, 1 ether);
        vm.prank(org);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.buyListed{value: 0.8 ether}(t);
        uint256 benBefore = ben.balance;
        vm.prank(cai);
        tx_.buyListed{value: 0.8 ether}(t);
        assertEq(ben.balance - benBefore, 0.8 ether);
        Tickets.Ticket memory k = tx_.getTicket(t);
        assertEq(k.owner, cai);
        assertFalse(k.listed);
        vm.prank(dee);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.buyListed{value: 0.8 ether}(t);
        // Giving it on; listing again and taking it off.
        vm.prank(cai);
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.give(t, address(0));
        vm.prank(cai);
        tx_.give(t, dee);
        assertEq(tx_.getTicket(t).owner, dee);
        vm.prank(dee);
        tx_.list(t, 0);
        vm.prank(dee);
        tx_.unlist(t);
        vm.prank(dee);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.unlist(t);
        assertEq(tx_.ticketsOf(dee)[0], t);
        // A used ticket can't move; nor any ticket once the event has ended.
        uint256 u = _buy(id, ben, 1);
        Tickets.Event memory v = tx_.getEvent(id);
        vm.warp(v.startsAt);
        vm.prank(org);
        tx_.checkIn(t);
        vm.prank(dee);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.give(t, ben);
        vm.prank(ben);
        tx_.give(u, cai);
        vm.warp(v.endsAt);
        vm.prank(cai);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.give(u, ben);
        vm.prank(cai);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.list(u, 1);
    }

    function test_returnsBeforeTheCutoff() public {
        Tickets.EventInput memory e = _in();
        e.capacity = 2;
        e.returnUntil = t0 + 3 days;
        e.returnFeeBps = 1000;
        uint256 id = _make(e);
        uint256 t = _buy(id, ben, 2);
        vm.prank(cai);
        vm.expectRevert(Tickets.SoldOut.selector);
        tx_.buy{value: 1 ether}(id, 1);
        uint256 before = ben.balance;
        vm.prank(ben);
        tx_.returnTicket(t);
        assertEq(ben.balance - before, 0.9 ether);
        assertEq(tx_.getTicket(t).owner, address(0));
        vm.prank(ben);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.returnTicket(t);
        // The place is free again.
        _buy(id, cai, 1);
        vm.warp(e.returnUntil);
        vm.prank(ben);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.returnTicket(t + 1);
        // The organiser keeps the 0.1 return fee.
        vm.warp(uint256(e.endsAt) + 2 days);
        tx_.close(id);
        assertEq(org.balance, 2.1 ether - 0.0105 ether);
        assertEq(address(tx_).balance, 0);
    }

    function test_noReturnsUnlessAllowed() public {
        uint256 id = _make(_in());
        uint256 t = _buy(id, ben, 1);
        vm.prank(ben);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.returnTicket(t);
        assertEq(tx_.getEvent(id).returnFeeBps, 0);
    }

    function test_cancelRefundsEveryTicket() public {
        Tickets.EventInput memory e = _in();
        e.returnUntil = t0 + 1 days;
        e.returnFeeBps = 2000;
        uint256 id = _make(e);
        uint256 b = _buy(id, ben, 2);
        uint256 c = _buy(id, cai, 1);
        uint256 d = _buy(id, dee, 1);
        vm.prank(dee);
        tx_.returnTicket(d); // 0.2 kept for the organiser
        vm.warp(e.startsAt);
        vm.prank(org);
        tx_.checkIn(b);
        vm.prank(stranger);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.cancel(id);
        vm.prank(org);
        tx_.cancel(id);
        assertEq(org.balance, 0.199 ether);
        vm.prank(org);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.cancel(id);
        vm.prank(ben);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.give(b + 1, cai);
        // Every ticket, used or not, gets the price back, once.
        vm.prank(cai);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.refund(_ids(b));
        uint256 before = ben.balance;
        vm.prank(ben);
        assertEq(tx_.refund(_ids(b, b + 1)), 2 ether);
        assertEq(ben.balance - before, 2 ether);
        vm.prank(ben);
        vm.expectRevert(Tickets.NothingOwed.selector);
        tx_.refund(_ids(b));
        vm.prank(cai);
        tx_.refund(_ids(c));
        assertEq(address(tx_).balance, 0);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.close(id);
    }

    function test_reportsFailAnEvent() public {
        uint256 id = _make(_in());
        uint256 b = _buy(id, ben, 2);
        uint256 c = _buy(id, cai, 1);
        uint256 d = _buy(id, dee, 1);
        Tickets.Event memory v = tx_.getEvent(id);
        // Not before it starts.
        vm.prank(ben);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.report(_ids(b));
        vm.warp(v.startsAt);
        vm.prank(org);
        tx_.checkIn(d);
        vm.prank(dee);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.report(_ids(d)); // got in
        vm.prank(cai);
        tx_.report(_ids(c));
        vm.prank(cai);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.report(_ids(c));
        // cai arrives after all: the report is withdrawn.
        vm.prank(org);
        tx_.checkIn(c);
        assertEq(tx_.getEvent(id).reports, 0);
        vm.prank(stranger);
        vm.expectRevert(Tickets.NotAllowed.selector);
        tx_.report(_ids(b));
        vm.warp(v.endsAt + 1 days);
        vm.prank(ben);
        tx_.report(_ids(b, b + 1));
        vm.warp(uint256(v.endsAt) + 2 days);
        vm.prank(ben);
        vm.expectRevert(Tickets.NotNow.selector);
        tx_.report(_ids(b));
        // 2 of 4 reported: it fails. The organiser is paid for the 2 checked in; ben gets 2 back.
        tx_.close(id);
        v = tx_.getEvent(id);
        assertEq(uint8(v.state), uint8(Tickets.State.Failed));
        assertEq(org.balance, 1.99 ether);
        vm.prank(dee);
        vm.expectRevert(Tickets.NothingOwed.selector);
        tx_.refund(_ids(d));
        uint256 before = ben.balance;
        vm.prank(ben);
        tx_.refund(_ids(b, b + 1));
        assertEq(ben.balance - before, 2 ether);
        assertEq(address(tx_).balance, 0);
    }

    function test_fewReportsDontStopPayment() public {
        uint256 id = _make(_in());
        uint256 b = _buy(id, ben, 1);
        _buy(id, cai, 2);
        Tickets.Event memory v = tx_.getEvent(id);
        vm.warp(v.startsAt);
        vm.prank(ben);
        tx_.report(_ids(b));
        vm.warp(uint256(v.endsAt) + 2 days);
        tx_.close(id);
        assertEq(uint8(tx_.getEvent(id).state), uint8(Tickets.State.Paid));
        assertEq(org.balance, 2.985 ether);
    }

    function test_createRules() public {
        Tickets.EventInput memory e = _in();
        vm.startPrank(org);
        e.token = ben;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.capacity = 0;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e.capacity = 100_001;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.perWallet = 5;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.salesEnd = t0;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.salesEnd = e.startsAt + 1;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.startsAt = t0 + 366 days;
        e.endsAt = e.startsAt + 1;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.endsAt = e.startsAt;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e.endsAt = e.startsAt + 30 days + 1;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.returnUntil = e.salesEnd + 1;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.returnUntil = t0 + 1 days;
        e.returnFeeBps = 5001;
        vm.expectRevert(Tickets.BadTerms.selector);
        tx_.create(e);
        e = _in();
        e.title = "";
        vm.expectRevert(Tickets.BadText.selector);
        tx_.create(e);
        e.title = string(new bytes(81));
        vm.expectRevert(Tickets.BadText.selector);
        tx_.create(e);
        e = _in();
        e.place = string(new bytes(121));
        vm.expectRevert(Tickets.BadText.selector);
        tx_.create(e);
        e = _in();
        e.about = string(new bytes(601));
        vm.expectRevert(Tickets.BadText.selector);
        tx_.create(e);
        // Limits are inclusive; a return fee without returns is ignored.
        e = _in();
        e.perWallet = 0;
        e.returnFeeBps = 3000;
        e.title = string(new bytes(80));
        e.place = string(new bytes(120));
        e.about = string(new bytes(600));
        e.endsAt = e.startsAt + 30 days;
        uint256 id = tx_.create(e);
        vm.stopPrank();
        assertEq(tx_.getEvent(id).returnFeeBps, 0);
        _buy(id, ben, 4); // no wallet limit
        vm.expectRevert(Tickets.BadEvent.selector);
        tx_.getEvent(1);
        vm.expectRevert(Tickets.BadTicket.selector);
        tx_.getTicket(4);
    }

    function test_coinAndFreeEvents() public {
        Tickets.EventInput memory e = _in();
        e.token = address(coin);
        e.price = 50e18;
        uint256 id = _make(e);
        coin.mint(ben, 200e18);
        vm.startPrank(ben);
        coin.approve(address(tx_), type(uint256).max);
        vm.expectRevert(Tickets.BadAmount.selector);
        tx_.buy{value: 1}(id, 1);
        uint256 t = tx_.buy(id, 2);
        tx_.list(t, 40e18);
        vm.stopPrank();
        coin.mint(cai, 40e18);
        vm.startPrank(cai);
        coin.approve(address(tx_), type(uint256).max);
        tx_.buyListed(t);
        vm.stopPrank();
        assertEq(coin.balanceOf(ben), 140e18);
        vm.warp(uint256(e.endsAt) + 2 days);
        tx_.close(id);
        assertEq(coin.balanceOf(org), 100e18);
        assertEq(address(vault).balance, 0);

        // Free tickets still have a limit, a door and a check-in.
        e = _in();
        e.price = 0;
        e.salesEnd = uint40(block.timestamp + 1 days);
        e.startsAt = e.salesEnd;
        e.endsAt = e.startsAt + 1 hours;
        uint256 f = _make(e);
        vm.prank(dee);
        uint256 ft = tx_.buy(f, 2);
        vm.prank(stranger);
        vm.expectRevert(Tickets.BadAmount.selector);
        tx_.buy{value: 1}(f, 1);
        vm.warp(e.startsAt);
        vm.prank(org);
        tx_.checkIn(ft);
        vm.warp(uint256(e.endsAt) + 2 days);
        tx_.close(f);
        assertEq(uint8(tx_.getEvent(f).state), uint8(Tickets.State.Paid));
    }

    function test_taxedCoinIsRefused() public {
        TaxCoin tax = new TaxCoin();
        Tickets.EventInput memory e = _in();
        e.token = address(tax);
        uint256 id = _make(e);
        tax.mint(ben, 10 ether);
        vm.startPrank(ben);
        tax.approve(address(tx_), type(uint256).max);
        vm.expectRevert(Tickets.BadAmount.selector);
        tx_.buy(id, 1);
        vm.stopPrank();
    }

    function test_walletsThatRefuseOrBurnGasCantBlockAnything() public {
        Wallet o = new Wallet();
        Wallet h = new Wallet();
        vm.deal(address(h), 10 ether);
        Tickets.EventInput memory e = _in();
        e.perWallet = 0;
        o.exec(address(tx_), 0, abi.encodeCall(Tickets.create, (e)));
        h.exec(address(tx_), 3 ether, abi.encodeCall(Tickets.buy, (0, 3)));
        // A seller that burns gas still gets paid later.
        h.exec(address(tx_), 0, abi.encodeCall(Tickets.list, (0, 1 ether)));
        h.setMode(2);
        vm.prank(ben);
        tx_.buyListed{value: 1 ether}(0);
        assertEq(tx_.owed(address(h), address(0)), 1 ether);
        // An organiser that refuses its payout.
        o.setMode(1);
        vm.warp(uint256(e.endsAt) + 2 days);
        tx_.close(0);
        assertEq(tx_.owed(address(o), address(0)), 2.985 ether);
        address[] memory t = new address[](1);
        vm.expectRevert(Tickets.TransferFailed.selector);
        tx_.withdraw(address(o), t);
        o.setMode(0);
        h.setMode(0);
        tx_.withdraw(address(o), t);
        tx_.withdraw(address(h), t);
        assertEq(address(o).balance, 2.985 ether);
        assertEq(address(h).balance, 8 ether);
        vm.expectRevert(Tickets.NothingOwed.selector);
        tx_.withdraw(address(o), t);
        assertEq(address(tx_).balance, 0);
    }

    function test_feeIsFixedPerEvent() public {
        uint256 a = _make(_in());
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        tx_.setFee(0);
        vm.prank(owner);
        vm.expectRevert(Tickets.InvalidConfig.selector);
        tx_.setFee(201);
        vm.prank(owner);
        tx_.setFee(200);
        uint256 b = _make(_in());
        _buy(a, ben, 2);
        _buy(b, ben, 2);
        vm.warp(t0 + 9 days);
        tx_.close(a);
        tx_.close(b);
        assertEq(org.balance, 1.99 ether + 1.96 ether);
        assertEq(address(vault).balance, 0.05 ether);
    }

    /// Any mix of buys, returns, check-ins, reports and a cancel or a close: what's paid out and refunded adds up to
    /// exactly what came in, and nothing is left behind.
    function testFuzz_everythingAddsUp(
        uint8[6] memory buys,
        uint8 returns_,
        uint8 checked,
        uint8 reported,
        uint16 retFee,
        bool cancel
    ) public {
        Tickets.EventInput memory e = _in();
        e.capacity = 100;
        e.perWallet = 0;
        e.price = 0.37 ether;
        e.returnUntil = t0 + 1 days;
        e.returnFeeBps = uint16(bound(retFee, 0, 5000));
        uint256 id = _make(e);
        address[6] memory who;
        uint256 n;
        for (uint256 i; i < 6; ++i) {
            who[i] = address(uint160(0x20000 + i));
            uint256 k = bound(buys[i], 0, 16);
            vm.deal(who[i], 100 ether);
            if (k > 0) {
                vm.prank(who[i]);
                tx_.buy{value: e.price * k}(id, k);
            }
            n += k;
        }
        uint256 paidIn = n * e.price;
        // Returns from the start of the list.
        uint256 r = n == 0 ? 0 : bound(returns_, 0, n - 1);
        uint256 returnedOut;
        for (uint256 t; t < r; ++t) {
            address h = tx_.getTicket(t).owner;
            uint256 b = h.balance;
            vm.prank(h);
            tx_.returnTicket(t);
            returnedOut += h.balance - b;
        }
        vm.warp(e.startsAt);
        uint256 live = n - r;
        uint256 c = live == 0 ? 0 : bound(checked, 0, live);
        for (uint256 t = r; t < r + c; ++t) {
            vm.prank(org);
            tx_.checkIn(t);
        }
        uint256 rep = bound(reported, 0, live - c);
        for (uint256 t = r + c; t < r + c + rep; ++t) {
            vm.prank(tx_.getTicket(t).owner);
            tx_.report(_ids(t));
        }
        if (cancel) {
            vm.prank(org);
            tx_.cancel(id);
        } else {
            vm.warp(uint256(e.endsAt) + 2 days);
            tx_.close(id);
        }
        Tickets.State s = tx_.getEvent(id).state;
        uint256 refunded;
        if (s != Tickets.State.Paid) {
            for (uint256 t = r; t < n; ++t) {
                Tickets.Ticket memory k = tx_.getTicket(t);
                if (s == Tickets.State.Failed && k.used) continue;
                uint256 b = k.owner.balance;
                vm.prank(k.owner);
                tx_.refund(_ids(t));
                refunded += k.owner.balance - b;
            }
        }
        assertEq(org.balance + address(vault).balance + returnedOut + refunded, paidIn);
        assertEq(address(tx_).balance, 0);
        assertEq(tx_.getEvent(id).funds, 0);
    }
}
