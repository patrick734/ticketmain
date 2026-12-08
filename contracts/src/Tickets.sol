// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title Tickets
 * @notice Event tickets whose money is held until the event has happened. An organiser sets up an event with a price in
 *         HYPE or a token, how many tickets there are, when sales close and when it starts and ends. Ticket money waits
 *         in this contract, not with the organiser.
 *
 *         Holders can give a ticket away, or resell it here for at most what it cost. The organiser can allow returns
 *         until a cutoff, keeping a return fee they chose. At the door, the organiser or a door wallet they named
 *         checks each ticket in once.
 *
 *         Once the event and a report window after it are over, anyone can pay the organiser. Holders whose ticket
 *         wasn't checked in can report the event in that window; if reports reach half of the tickets out, the event
 *         fails: the organiser is paid only for tickets that were checked in, and every other holder takes back the
 *         ticket price. If the organiser cancels instead, every holder takes back the price.
 *
 *         The fee (`feeBps` when the event was made, 0.5% at launch, at most 2%) is taken only from HYPE paid to the
 *         organiser, and goes to the fee vault. Payments a wallet won't accept wait in the contract for that wallet. The
 *         owner can change only the fee for events made afterwards.
 */
contract Tickets is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum State {
        Open, // selling, or held until it's paid out
        Cancelled, // by the organiser: every ticket can be refunded
        Failed, // reported: tickets not checked in can be refunded
        Paid // the organiser has been paid

    }

    struct Event {
        address organiser;
        address token; // address(0) = HYPE
        uint128 price;
        uint128 funds; // held for this event: prices of tickets out, plus return fees kept
        uint32 capacity;
        uint32 sold; // tickets out now (bought, less returned)
        uint32 checkedIn;
        uint32 reports;
        uint16 perWallet; // tickets one wallet can buy from the organiser; 0 = no limit
        uint16 feeBps;
        uint16 returnFeeBps;
        uint40 createdAt;
        uint40 salesEnd;
        uint40 startsAt;
        uint40 endsAt;
        uint40 returnUntil; // 0 = no returns
        uint40 closedAt; // cancelled, failed or paid
        State state;
        string title;
        string place;
        string about;
    }

    struct Ticket {
        uint64 eventId;
        address owner; // address(0) once returned
        uint128 listPrice; // resale price while listed
        bool listed;
        bool used; // checked in
        bool reported;
        bool refunded;
    }

    /// What an organiser fills in to make an event.
    struct EventInput {
        address token;
        uint128 price;
        uint32 capacity;
        uint16 perWallet;
        uint40 salesEnd;
        uint40 startsAt;
        uint40 endsAt;
        uint40 returnUntil;
        uint16 returnFeeBps;
        string title;
        string place;
        string about;
    }

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200;
    uint16 public constant MAX_RETURN_FEE_BPS = 5_000;
    uint32 public constant MAX_CAPACITY = 100_000;
    uint256 public constant MAX_PER_BUY = 20;
    uint256 public constant MAX_AHEAD = 365 days;
    uint256 public constant MAX_LENGTH = 30 days;
    uint256 public constant DOORS_OPEN = 12 hours; // check-ins start this long before the event
    uint256 public constant REPORT_WINDOW = 2 days; // after the event ends
    uint256 public constant MAX_TITLE = 80;
    uint256 public constant MAX_PLACE = 120;
    uint256 public constant MAX_ABOUT = 600;
    address public constant HYPE = address(0);
    uint256 public constant PUSH_GAS = 50_000;

    address payable public immutable feeVault;
    uint16 public feeBps;

    Event[] private _events;
    Ticket[] private _tickets;
    mapping(uint256 id => uint256[]) private _eventTickets;
    mapping(address organiser => uint256[]) private _organisedBy;
    /// Tickets a wallet has held (some may since have moved on; check `owner`).
    mapping(address wallet => uint256[]) private _ticketsOf;
    mapping(uint256 id => mapping(address wallet => uint256)) public boughtBy;
    mapping(uint256 id => mapping(address wallet => bool)) public isDoor;
    /// Payments a wallet didn't accept, waiting to be withdrawn: wallet => token => amount.
    mapping(address wallet => mapping(address token => uint256)) public owed;

    event Created(
        uint256 indexed id, address indexed organiser, address token, uint256 price, uint32 capacity, uint256 startsAt
    );
    event Bought(uint256 indexed id, address indexed buyer, uint256 firstTicket, uint256 count, uint256 paid);
    event Given(uint256 indexed ticket, address indexed from, address indexed to);
    event Listed(uint256 indexed ticket, uint256 price);
    event Unlisted(uint256 indexed ticket);
    event Resold(uint256 indexed ticket, address indexed from, address indexed to, uint256 price);
    event Returned(uint256 indexed ticket, address indexed holder, uint256 refund);
    event DoorSet(uint256 indexed id, address indexed wallet, bool allowed);
    event CheckedIn(uint256 indexed ticket, address indexed by);
    event Reported(uint256 indexed ticket, address indexed holder, uint32 reports);
    event Cancelled(uint256 indexed id);
    event Closed(uint256 indexed id, bool failed, uint256 toOrganiser, uint256 fee);
    event Refunded(uint256 indexed ticket, address indexed holder, uint256 amount);
    event Paid(address indexed wallet, address indexed token, uint256 amount, bool delivered);
    event Withdrawn(address indexed wallet, address indexed token, uint256 amount);
    event FeeSet(uint16 feeBps);

    error InvalidConfig();
    error BadEvent();
    error BadTicket();
    error BadTerms();
    error BadText();
    error BadAmount();
    error NotAllowed();
    error NotNow();
    error SoldOut();
    error NothingOwed();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        _setFee(feeBps_);
    }

    // ---------------------------------------------------------------- organising

    /// @notice Makes an event. Sales close at `salesEnd`, no later than `startsAt`. Returns are allowed until
    ///         `returnUntil` (0 for none), keeping `returnFeeBps` of the price for the organiser.
    function create(EventInput calldata e) external returns (uint256 id) {
        _checkTerms(e);
        id = _events.length;
        Event storage v = _events.push();
        v.organiser = msg.sender;
        v.token = e.token;
        v.price = e.price;
        v.capacity = e.capacity;
        v.perWallet = e.perWallet;
        v.feeBps = feeBps;
        v.returnFeeBps = e.returnUntil == 0 ? 0 : e.returnFeeBps;
        v.createdAt = uint40(block.timestamp);
        v.salesEnd = e.salesEnd;
        v.startsAt = e.startsAt;
        v.endsAt = e.endsAt;
        v.returnUntil = e.returnUntil;
        v.title = e.title;
        v.place = e.place;
        v.about = e.about;
        _organisedBy[msg.sender].push(id);
        emit Created(id, msg.sender, e.token, e.price, e.capacity, e.startsAt);
    }

    /// @notice The organiser names a wallet that can check tickets in at the door, or removes it.
    function setDoor(uint256 id, address wallet, bool allowed) external {
        Event storage v = _get(id);
        if (msg.sender != v.organiser) revert NotAllowed();
        if (wallet == address(0)) revert BadTerms();
        isDoor[id][wallet] = allowed;
        emit DoorSet(id, wallet, allowed);
    }

    /// @notice The organiser calls the event off. Every holder can then take back the ticket price; return fees
    ///         already kept go to the organiser.
    function cancel(uint256 id) external nonReentrant {
        Event storage v = _get(id);
        if (msg.sender != v.organiser) revert NotAllowed();
        if (v.state != State.Open) revert NotNow();
        v.state = State.Cancelled;
        v.closedAt = uint40(block.timestamp);
        emit Cancelled(id);
        // What isn't owed back to holders is the return fees the organiser kept.
        _payOrganiser(id, v, v.funds - uint256(v.price) * v.sold, false);
    }

    /// @notice Pays the organiser once the event and its report window are over. Anyone can call it. If holders of at
    ///         least half the tickets out reported the event, it fails instead: the organiser is paid for tickets that
    ///         were checked in, and other holders take back the price.
    function close(uint256 id) external nonReentrant {
        Event storage v = _get(id);
        if (v.state != State.Open) revert NotNow();
        if (block.timestamp < uint256(v.endsAt) + REPORT_WINDOW) revert NotNow();
        bool failed = v.sold > 0 && uint256(v.reports) * 2 >= v.sold;
        v.state = failed ? State.Failed : State.Paid;
        v.closedAt = uint40(block.timestamp);
        uint256 kept = failed ? uint256(v.price) * (v.sold - v.checkedIn) : 0;
        _payOrganiser(id, v, v.funds - kept, failed);
    }

    // ---------------------------------------------------------------- buying

    /// @notice Buys `count` tickets from the organiser at the event's price (send HYPE with it, or approve the token).
    function buy(uint256 id, uint256 count) external payable nonReentrant returns (uint256 first) {
        Event storage v = _get(id);
        if (v.state != State.Open || block.timestamp >= v.salesEnd) revert NotNow();
        if (msg.sender == v.organiser) revert NotAllowed();
        if (count == 0 || count > MAX_PER_BUY) revert BadAmount();
        if (v.sold + count > v.capacity) revert SoldOut();
        uint256 mine = boughtBy[id][msg.sender] + count;
        if (v.perWallet != 0 && mine > v.perWallet) revert NotAllowed();
        boughtBy[id][msg.sender] = mine;
        uint256 total = uint256(v.price) * count;
        _take(v.token, total);
        v.sold += uint32(count);
        v.funds += uint128(total);
        first = _tickets.length;
        for (uint256 i; i < count; ++i) {
            _tickets.push(
                Ticket({
                    eventId: uint64(id),
                    owner: msg.sender,
                    listPrice: 0,
                    listed: false,
                    used: false,
                    reported: false,
                    refunded: false
                })
            );
            _eventTickets[id].push(first + i);
            _ticketsOf[msg.sender].push(first + i);
        }
        emit Bought(id, msg.sender, first, count, total);
    }

    /// @notice Gives a ticket to another wallet, until the event ends.
    function give(uint256 ticket, address to) external {
        Ticket storage t = _mine(ticket);
        _movable(t);
        if (to == address(0) || to == address(this) || to == t.owner) revert BadTerms();
        emit Given(ticket, t.owner, to);
        _move(ticket, t, to);
    }

    /// @notice Lists a ticket for resale here, at no more than the event's price.
    function list(uint256 ticket, uint128 price) external {
        Ticket storage t = _mine(ticket);
        Event storage v = _movable(t);
        if (price > v.price) revert BadAmount();
        t.listed = true;
        t.listPrice = price;
        emit Listed(ticket, price);
    }

    function unlist(uint256 ticket) external {
        Ticket storage t = _mine(ticket);
        if (!t.listed) revert NotNow();
        t.listed = false;
        t.listPrice = 0;
        emit Unlisted(ticket);
    }

    /// @notice Buys a listed ticket at its listed price; the seller is paid straight away, with no fee.
    function buyListed(uint256 ticket) external payable nonReentrant {
        Ticket storage t = _ticket(ticket);
        Event storage v = _movable(t);
        if (!t.listed) revert NotNow();
        address seller = t.owner;
        if (msg.sender == seller || msg.sender == v.organiser) revert NotAllowed();
        uint256 price = t.listPrice;
        _take(v.token, price);
        emit Resold(ticket, seller, msg.sender, price);
        _move(ticket, t, msg.sender);
        _pay(seller, v.token, price);
    }

    /// @notice Returns a ticket to the organiser before the return cutoff, for the price less the return fee.
    function returnTicket(uint256 ticket) external nonReentrant {
        Ticket storage t = _mine(ticket);
        Event storage v = _events[t.eventId];
        if (v.state != State.Open || v.returnUntil == 0 || block.timestamp >= v.returnUntil || t.used) revert NotNow();
        uint256 back = uint256(v.price) - uint256(v.price) * v.returnFeeBps / BPS;
        address holder = t.owner;
        t.owner = address(0);
        t.listed = false;
        t.listPrice = 0;
        v.sold -= 1;
        v.funds -= uint128(back);
        emit Returned(ticket, holder, back);
        _pay(holder, v.token, back);
    }

    // ---------------------------------------------------------------- the door

    /// @notice The organiser or a door wallet checks a ticket in, from `DOORS_OPEN` before the start until the end.
    function checkIn(uint256 ticket) external {
        Ticket storage t = _ticket(ticket);
        Event storage v = _events[t.eventId];
        if (msg.sender != v.organiser && !isDoor[t.eventId][msg.sender]) revert NotAllowed();
        if (t.owner == address(0)) revert BadTicket();
        if (v.state != State.Open || t.used) revert NotNow();
        if (block.timestamp + DOORS_OPEN < v.startsAt || block.timestamp >= v.endsAt) revert NotNow();
        t.used = true;
        t.listed = false;
        t.listPrice = 0;
        v.checkedIn += 1;
        if (t.reported) {
            // Someone who reported and then got in has no complaint left.
            t.reported = false;
            v.reports -= 1;
        }
        emit CheckedIn(ticket, msg.sender);
    }

    /// @notice A holder whose tickets weren't checked in reports that the event didn't happen as promised, from its
    ///         start until the report window closes. One report per ticket.
    function report(uint256[] calldata tickets) external {
        for (uint256 i; i < tickets.length; ++i) {
            Ticket storage t = _mine(tickets[i]);
            Event storage v = _events[t.eventId];
            if (v.state != State.Open || t.used || t.reported) revert NotNow();
            if (block.timestamp < v.startsAt || block.timestamp >= uint256(v.endsAt) + REPORT_WINDOW) revert NotNow();
            t.reported = true;
            v.reports += 1;
            emit Reported(tickets[i], msg.sender, v.reports);
        }
    }

    // ---------------------------------------------------------------- refunds

    /// @notice Takes back the price of the caller's tickets in one event: any ticket if it was cancelled, tickets
    ///         that weren't checked in if it failed.
    function refund(uint256[] calldata tickets) external nonReentrant returns (uint256 total) {
        if (tickets.length == 0) revert BadTicket();
        uint64 id = _ticket(tickets[0]).eventId;
        Event storage v = _events[id];
        if (v.state != State.Cancelled && v.state != State.Failed) revert NotNow();
        for (uint256 i; i < tickets.length; ++i) {
            Ticket storage t = _mine(tickets[i]);
            if (t.eventId != id) revert BadTicket();
            if (t.refunded || (v.state == State.Failed && t.used)) revert NothingOwed();
            t.refunded = true;
            total += v.price;
            emit Refunded(tickets[i], msg.sender, v.price);
        }
        v.funds -= uint128(total);
        _pay(msg.sender, v.token, total);
    }

    /// @notice Withdraws what's waiting for `wallet` (payments its wallet didn't accept), to that wallet.
    function withdraw(address wallet, address[] calldata tokens) external nonReentrant {
        bool any;
        for (uint256 i; i < tokens.length; ++i) {
            uint256 amount = owed[wallet][tokens[i]];
            if (amount == 0) continue;
            owed[wallet][tokens[i]] = 0;
            if (!_tryTransfer(tokens[i], wallet, amount)) revert TransferFailed();
            emit Withdrawn(wallet, tokens[i], amount);
            any = true;
        }
        if (!any) revert NothingOwed();
    }

    // -------------------------------------------------------------------- reads

    function eventCount() external view returns (uint256) {
        return _events.length;
    }

    function ticketCount() external view returns (uint256) {
        return _tickets.length;
    }

    function getEvent(uint256 id) public view returns (Event memory) {
        return _get(id);
    }

    function getEvents(uint256[] calldata ids) external view returns (Event[] memory out) {
        out = new Event[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            out[i] = _get(ids[i]);
        }
    }

    function getTicket(uint256 ticket) external view returns (Ticket memory) {
        return _ticket(ticket);
    }

    function getTickets(uint256[] calldata tickets) external view returns (Ticket[] memory out) {
        out = new Ticket[](tickets.length);
        for (uint256 i; i < tickets.length; ++i) {
            out[i] = _ticket(tickets[i]);
        }
    }

    /// @notice Ticket ids of an event, in the order they were bought, from `start`, at most `count`.
    function eventTickets(uint256 id, uint256 start, uint256 count) external view returns (uint256[] memory out) {
        _get(id);
        uint256[] storage all = _eventTickets[id];
        uint256 end = start + count > all.length ? all.length : start + count;
        out = new uint256[](end > start ? end - start : 0);
        for (uint256 i; i < out.length; ++i) {
            out[i] = all[start + i];
        }
    }

    function organisedBy(address organiser) external view returns (uint256[] memory) {
        return _organisedBy[organiser];
    }

    /// @notice Tickets a wallet has held, including ones it has since given, sold or returned (check `owner`).
    function ticketsOf(address wallet) external view returns (uint256[] memory) {
        return _ticketsOf[wallet];
    }

    function owedMany(address wallet, address[] calldata tokens) external view returns (uint256[] memory out) {
        out = new uint256[](tokens.length);
        for (uint256 i; i < tokens.length; ++i) {
            out[i] = owed[wallet][tokens[i]];
        }
    }

    // -------------------------------------------------------------------- owner

    /// @notice Changes the fee for events made from now on. Existing ones keep theirs.
    function setFee(uint16 feeBps_) external onlyOwner {
        _setFee(feeBps_);
    }

    // ----------------------------------------------------------------- internal

    function _get(uint256 id) private view returns (Event storage) {
        if (id >= _events.length) revert BadEvent();
        return _events[id];
    }

    function _ticket(uint256 ticket) private view returns (Ticket storage) {
        if (ticket >= _tickets.length) revert BadTicket();
        return _tickets[ticket];
    }

    function _mine(uint256 ticket) private view returns (Ticket storage t) {
        t = _ticket(ticket);
        if (t.owner != msg.sender) revert NotAllowed();
    }

    /// A ticket can change hands while its event is open and hasn't ended, and it hasn't been used.
    function _movable(Ticket storage t) private view returns (Event storage v) {
        v = _events[t.eventId];
        if (t.owner == address(0)) revert BadTicket();
        if (v.state != State.Open || block.timestamp >= v.endsAt || t.used) revert NotNow();
    }

    function _move(uint256 ticket, Ticket storage t, address to) private {
        t.owner = to;
        t.listed = false;
        t.listPrice = 0;
        _ticketsOf[to].push(ticket);
    }

    function _checkTerms(EventInput calldata e) private view {
        if (e.token != HYPE && e.token.code.length == 0) revert BadTerms();
        if (e.capacity == 0 || e.capacity > MAX_CAPACITY || e.perWallet > e.capacity) revert BadTerms();
        if (e.salesEnd <= block.timestamp || e.salesEnd > e.startsAt) revert BadTerms();
        if (e.startsAt > block.timestamp + MAX_AHEAD) revert BadTerms();
        if (e.endsAt <= e.startsAt || e.endsAt > uint256(e.startsAt) + MAX_LENGTH) revert BadTerms();
        if (e.returnUntil != 0 && (e.returnUntil <= block.timestamp || e.returnUntil > e.salesEnd)) revert BadTerms();
        if (e.returnFeeBps > MAX_RETURN_FEE_BPS) revert BadTerms();
        uint256 n = bytes(e.title).length;
        if (n == 0 || n > MAX_TITLE || bytes(e.place).length > MAX_PLACE || bytes(e.about).length > MAX_ABOUT) {
            revert BadText();
        }
    }

    function _payOrganiser(uint256 id, Event storage v, uint256 amount, bool failed) private {
        v.funds -= uint128(amount);
        uint256 fee = v.token == HYPE ? amount * v.feeBps / BPS : 0;
        if (fee > 0) {
            (bool ok,) = feeVault.call{value: fee}("");
            if (!ok) revert TransferFailed();
        }
        if (v.state != State.Cancelled) emit Closed(id, failed, amount - fee, fee);
        _pay(v.organiser, v.token, amount - fee);
    }

    function _take(address token, uint256 amount) private {
        if (token == HYPE) {
            if (msg.value != amount) revert BadAmount();
        } else {
            if (msg.value != 0) revert BadAmount();
            if (amount == 0) return;
            uint256 before = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
            // A token that takes a cut in transit would leave the event short of what its holders paid.
            if (IERC20(token).balanceOf(address(this)) - before != amount) revert BadAmount();
        }
    }

    /// Tries to deliver; if the wallet won't take it, it waits in `owed` for them. HYPE is sent with limited gas and
    /// without copying what the wallet returns, so no wallet can block a payout or a refund.
    function _pay(address to, address token, uint256 amount) private {
        if (amount == 0) return;
        bool ok;
        if (token == HYPE) {
            assembly ("memory-safe") {
                ok := call(PUSH_GAS, to, amount, 0, 0, 0, 0)
            }
        } else {
            ok = _tryTransfer(token, to, amount);
        }
        if (!ok) owed[to][token] += amount;
        emit Paid(to, token, amount, ok);
    }

    function _tryTransfer(address token, address to, uint256 amount) private returns (bool ok) {
        if (token == HYPE) {
            (ok,) = to.call{value: amount}("");
            return ok;
        }
        bytes memory ret;
        (ok, ret) = token.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        return ok && (ret.length == 0 ? token.code.length != 0 : abi.decode(ret, (bool)));
    }

    function _setFee(uint16 feeBps_) private {
        if (feeBps_ > MAX_FEE_BPS) revert InvalidConfig();
        feeBps = feeBps_;
        emit FeeSet(feeBps_);
    }
}
