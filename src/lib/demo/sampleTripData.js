import { calculateEqualSplit } from '../expenses/expenseCalculations.js';

export const DEMO_CURRENT_USER_ID = 'demo-user-aarav';

function buildEqualExpense(expense, participantIds) {
  const shares = calculateEqualSplit(expense.amount_paise, participantIds).map((s, idx) => ({
    id: `${expense.id}-share-${idx + 1}`,
    expense_id: expense.id,
    trip_id: expense.trip_id,
    user_id: s.user_id,
    amount_paise: s.amount_paise,
    is_settled: false,
    settled_at: null,
    created_at: expense.incurred_at,
  }));
  return {
    expense: {
      ...expense,
      split_type: 'equal',
      participant_ids: [...participantIds],
      admin_included_member_ids: expense.admin_included_member_ids || [],
      created_by: expense.created_by || expense.paid_by,
      created_at: expense.incurred_at,
      updated_at: expense.incurred_at,
    },
    shares,
  };
}

function buildExactExpense(expense, exactMap) {
  const entries = Object.entries(exactMap);
  const participantIds = entries.map(([uid]) => uid);
  const shares = entries.map(([uid, amountPaise], idx) => ({
    id: `${expense.id}-share-${idx + 1}`,
    expense_id: expense.id,
    trip_id: expense.trip_id,
    user_id: uid,
    amount_paise: amountPaise,
    is_settled: false,
    settled_at: null,
    created_at: expense.incurred_at,
  }));
  return {
    expense: {
      ...expense,
      split_type: 'exact',
      participant_ids: participantIds,
      admin_included_member_ids: expense.admin_included_member_ids || [],
      created_by: expense.created_by || expense.paid_by,
      created_at: expense.incurred_at,
      updated_at: expense.incurred_at,
    },
    shares,
  };
}

/**
 * Returns a fresh clone of the clearly-labelled Sample Demo Trip dataset.
 * Never persisted to Supabase; all calculations run through the real
 * deterministic TripSplit engines.
 *
 * Showcases:
 * - 4 major destination stops + nested day-wise sightseeing sub-locations
 * - 3 route legs across distinct travel modes (train, car, bus)
 * - 5 members including a late joiner (Meera, Day 3) and early exit (Rohan, Day 4)
 * - Fixed/advance bookings, uneven equal splits (exact paise remainders),
 *   exact custom split, selected-member subset, payer-only-for-others, and circular debt
 * - Budget at 84.1% (50% & 75% Smart Budget Pulse alerts active immediately)
 * - Past dates so Trip Wrapped completed recap is ready immediately
 */
export function createSampleDemoTripData() {
  const tripId = 'demo-trip-highland-circuit';

  const trip = {
    id: tripId,
    title: 'Deccan & Nilgiri Highland Circuit',
    description:
      'Sample evaluation trip showcasing multi-stop routing, nested daily sightseeing, late-joiner & early-exit fairness rules, uneven splits, Smart Budget Pulse, and Trip Wrapped.',
    origin: 'Bengaluru',
    destination: 'Ooty',
    start_date: '2026-02-12',
    end_date: '2026-02-16',
    currency: 'INR',
    budget_paise: 6_000_000, // ₹60,000.00
    invite_code: 'DEMO2026',
    created_by: 'demo-user-aarav',
    created_at: '2026-02-10T09:00:00.000Z',
    updated_at: '2026-02-16T18:00:00.000Z',
  };

  const members = [
    {
      id: 'demo-mem-1',
      trip_id: tripId,
      user_id: 'demo-user-aarav',
      role: 'admin',
      joined_at: '2026-02-12T06:00:00.000Z',
      left_at: null,
      profile: {
        id: 'demo-user-aarav',
        full_name: 'Aarav Sharma',
        email: 'aarav.demo@tripsplit.example',
        avatar_url: null,
        upi_id: null,
      },
    },
    {
      id: 'demo-mem-2',
      trip_id: tripId,
      user_id: 'demo-user-priya',
      role: 'member',
      joined_at: '2026-02-12T06:10:00.000Z',
      left_at: null,
      profile: {
        id: 'demo-user-priya',
        full_name: 'Priya Nair',
        email: 'priya.demo@tripsplit.example',
        avatar_url: null,
        upi_id: null,
      },
    },
    {
      id: 'demo-mem-3',
      trip_id: tripId,
      user_id: 'demo-user-kabir',
      role: 'member',
      joined_at: '2026-02-12T06:20:00.000Z',
      left_at: null,
      profile: {
        id: 'demo-user-kabir',
        full_name: 'Kabir Verma',
        email: 'kabir.demo@tripsplit.example',
        avatar_url: null,
        upi_id: null,
      },
    },
    {
      id: 'demo-mem-4',
      trip_id: tripId,
      user_id: 'demo-user-rohan',
      role: 'member',
      joined_at: '2026-02-12T06:30:00.000Z',
      left_at: '2026-02-15T08:00:00.000Z', // Left early after Coorg, before Ooty
      profile: {
        id: 'demo-user-rohan',
        full_name: 'Rohan Mehta',
        email: 'rohan.demo@tripsplit.example',
        avatar_url: null,
        upi_id: null,
      },
    },
    {
      id: 'demo-mem-5',
      trip_id: tripId,
      user_id: 'demo-user-meera',
      role: 'member',
      joined_at: '2026-02-14T11:30:00.000Z', // Joined midway on Day 3 at Coorg
      left_at: null,
      profile: {
        id: 'demo-user-meera',
        full_name: 'Meera Iyer',
        email: 'meera.demo@tripsplit.example',
        avatar_url: null,
        upi_id: null,
      },
    },
  ];

  const stops = [
    {
      id: 'demo-stop-blr',
      trip_id: tripId,
      title: 'Bengaluru',
      location_name: 'Bengaluru, Karnataka',
      latitude: 12.9716,
      longitude: 77.5946,
      stop_order: 0,
      arrival_at: '2026-02-12T07:00:00.000Z',
      departure_at: '2026-02-12T11:00:00.000Z',
      duration_minutes: 240,
      notes: 'Group meetup & early breakfast before boarding Shatabdi Express.',
      created_by: 'demo-user-aarav',
    },
    {
      id: 'demo-stop-mys',
      trip_id: tripId,
      title: 'Mysuru',
      location_name: 'Mysuru, Karnataka',
      latitude: 12.2958,
      longitude: 76.6394,
      stop_order: 1,
      arrival_at: '2026-02-12T13:00:00.000Z',
      departure_at: '2026-02-14T07:00:00.000Z',
      duration_minutes: 2520,
      notes: 'Heritage palaces, silk weaving walk, and traditional Mysuru cuisine.',
      created_by: 'demo-user-aarav',
    },
    {
      id: 'demo-stop-coorg',
      trip_id: tripId,
      title: 'Coorg (Madikeri)',
      location_name: 'Madikeri, Kodagu, Karnataka',
      latitude: 12.4244,
      longitude: 75.7382,
      stop_order: 2,
      arrival_at: '2026-02-14T11:00:00.000Z',
      departure_at: '2026-02-15T10:00:00.000Z',
      duration_minutes: 1380,
      notes: 'Meera joins here on Day 3; Rohan departs early morning Day 4.',
      created_by: 'demo-user-aarav',
    },
    {
      id: 'demo-stop-ooty',
      trip_id: tripId,
      title: 'Ooty',
      location_name: 'Udhagamandalam, Tamil Nadu',
      latitude: 11.4102,
      longitude: 76.695,
      stop_order: 3,
      arrival_at: '2026-02-15T16:30:00.000Z',
      departure_at: '2026-02-16T17:00:00.000Z',
      duration_minutes: 1470,
      notes: 'Tea gardens, botanical park, and final lakeside wrap-up.',
      created_by: 'demo-user-aarav',
    },
  ];

  const subLocations = [
    {
      id: 'demo-sub-1',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-blr',
      name: 'CTR Malleshwaram (Benne Dosa)',
      category: 'food',
      day_number: 1,
      order_index: 0,
      estimated_time: '08:00 AM',
      estimated_cost: 300,
      is_completed: true,
      notes: 'Group breakfast before train departure.',
    },
    {
      id: 'demo-sub-2',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-blr',
      name: 'Cubbon Park Morning Walk',
      category: 'sightseeing',
      day_number: 1,
      order_index: 1,
      estimated_time: '09:30 AM',
      estimated_cost: 0,
      is_completed: true,
      notes: 'Quick stroll near the station.',
    },
    {
      id: 'demo-sub-3',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-mys',
      name: 'Mysore Palace Illumination',
      category: 'sightseeing',
      day_number: 1,
      order_index: 0,
      estimated_time: '06:30 PM',
      estimated_cost: 100,
      is_completed: true,
      notes: 'Evening lights and audio guide.',
    },
    {
      id: 'demo-sub-4',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-mys',
      name: 'Chamundi Hill Viewpoint',
      category: 'sightseeing',
      day_number: 2,
      order_index: 0,
      estimated_time: '07:30 AM',
      estimated_cost: 0,
      is_completed: true,
      notes: 'Early sunrise climb overlooking Mysuru.',
    },
    {
      id: 'demo-sub-5',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-mys',
      name: 'Devaraja Flower & Spice Market',
      category: 'shopping',
      day_number: 2,
      order_index: 1,
      estimated_time: '04:00 PM',
      estimated_cost: 400,
      is_completed: true,
      notes: 'Picked up Mysore Pak gift boxes.',
    },
    {
      id: 'demo-sub-6',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-coorg',
      name: 'Abbey Falls Trail',
      category: 'sightseeing',
      day_number: 1,
      order_index: 0,
      estimated_time: '02:00 PM',
      estimated_cost: 50,
      is_completed: true,
      notes: 'First stop after Meera joined the group.',
    },
    {
      id: 'demo-sub-7',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-coorg',
      name: "Raja's Seat Sunset Point",
      category: 'sightseeing',
      day_number: 1,
      order_index: 1,
      estimated_time: '05:30 PM',
      estimated_cost: 50,
      is_completed: true,
      notes: 'Valley views over Western Ghats.',
    },
    {
      id: 'demo-sub-8',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-coorg',
      name: 'Dubare River Rafting & Estate Walk',
      category: 'activity',
      day_number: 2,
      order_index: 0,
      estimated_time: '07:30 AM',
      estimated_cost: 850,
      is_completed: true,
      notes: 'Optional morning activity (Priya, Kabir, Meera).',
    },
    {
      id: 'demo-sub-9',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-ooty',
      name: 'Government Botanical Gardens',
      category: 'sightseeing',
      day_number: 1,
      order_index: 0,
      estimated_time: '04:45 PM',
      estimated_cost: 100,
      is_completed: true,
      notes: 'Terraced gardens after arriving from Coorg.',
    },
    {
      id: 'demo-sub-10',
      trip_id: tripId,
      parent_stop_id: 'demo-stop-ooty',
      name: 'Doddabetta Peak & Tea Factory',
      category: 'sightseeing',
      day_number: 2,
      order_index: 0,
      estimated_time: '10:00 AM',
      estimated_cost: 150,
      is_completed: true,
      notes: 'Highest peak in the Nilgiris.',
    },
  ];

  const legs = [
    {
      id: 'demo-leg-1',
      trip_id: tripId,
      from_stop_id: 'demo-stop-blr',
      to_stop_id: 'demo-stop-mys',
      transport_mode: 'train',
      leg_order: 0,
      distance_meters: 145000,
      duration_minutes: 120,
      notes: 'Shatabdi Express chair car',
      created_by: 'demo-user-aarav',
    },
    {
      id: 'demo-leg-2',
      trip_id: tripId,
      from_stop_id: 'demo-stop-mys',
      to_stop_id: 'demo-stop-coorg',
      transport_mode: 'car',
      leg_order: 1,
      distance_meters: 118000,
      duration_minutes: 210,
      notes: 'Hired Innova / Tempo Traveller via Hunsur',
      created_by: 'demo-user-aarav',
    },
    {
      id: 'demo-leg-3',
      trip_id: tripId,
      from_stop_id: 'demo-stop-coorg',
      to_stop_id: 'demo-stop-ooty',
      transport_mode: 'bus',
      leg_order: 2,
      distance_meters: 236000,
      duration_minutes: 360,
      notes: 'Scenic hill bus via Bandipur & Gudalur',
      created_by: 'demo-user-aarav',
    },
  ];

  const initialFour = [
    'demo-user-aarav',
    'demo-user-priya',
    'demo-user-kabir',
    'demo-user-rohan',
  ];
  const allFive = [
    'demo-user-aarav',
    'demo-user-priya',
    'demo-user-kabir',
    'demo-user-rohan',
    'demo-user-meera',
  ];
  const finalFourAfterRohanLeft = [
    'demo-user-aarav',
    'demo-user-priya',
    'demo-user-kabir',
    'demo-user-meera',
  ];

  const builtEntries = [
    // Day 1 (Feb 12) — Meera has NOT joined yet
    buildEqualExpense(
      {
        id: 'demo-exp-1',
        trip_id: tripId,
        stop_id: 'demo-stop-blr',
        route_leg_id: null,
        title: 'CTR Breakfast & Filter Coffee',
        description: 'Benne masala dosa and filter coffee for the initial group.',
        category: 'food',
        amount_paise: 124_000, // ₹1,240.00
        currency: 'INR',
        paid_by: 'demo-user-aarav',
        incurred_at: '2026-02-12T08:15:00.000Z',
        is_fixed_cost: false,
      },
      initialFour
    ),
    buildEqualExpense(
      {
        id: 'demo-exp-2',
        trip_id: tripId,
        stop_id: null,
        route_leg_id: 'demo-leg-1',
        title: 'Shatabdi Express Tickets (BLR → MYS)',
        description: 'Pre-booked AC chair car tickets for 4 travelers.',
        category: 'transport',
        amount_paise: 340_000, // ₹3,400.00
        currency: 'INR',
        paid_by: 'demo-user-priya',
        incurred_at: '2026-02-12T10:30:00.000Z',
        is_fixed_cost: true,
      },
      initialFour
    ),
    buildEqualExpense(
      {
        id: 'demo-exp-3',
        trip_id: tripId,
        stop_id: 'demo-stop-mys',
        route_leg_id: null,
        title: 'Mysuru Heritage Homestay (2 Nights)',
        description: 'Fixed advance stay booking near Agrahara.',
        category: 'stay',
        amount_paise: 720_000, // ₹7,200.00
        currency: 'INR',
        paid_by: 'demo-user-aarav',
        incurred_at: '2026-02-12T14:00:00.000Z',
        is_fixed_cost: true,
      },
      initialFour
    ),
    // Exact custom split example
    buildExactExpense(
      {
        id: 'demo-exp-4',
        trip_id: tripId,
        stop_id: 'demo-stop-mys',
        route_leg_id: null,
        title: 'Mysore Palace Dinner (Exact Items)',
        description: 'Split by exact dish prices ordered by each traveler.',
        category: 'food',
        amount_paise: 285_000, // ₹2,850.00
        currency: 'INR',
        paid_by: 'demo-user-kabir',
        incurred_at: '2026-02-12T20:15:00.000Z',
        is_fixed_cost: false,
      },
      {
        'demo-user-aarav': 82_000, // ₹820.00
        'demo-user-priya': 68_000, // ₹680.00
        'demo-user-kabir': 75_000, // ₹750.00
        'demo-user-rohan': 60_000, // ₹600.00
      }
    ),

    // Day 2 (Feb 13) — Uneven equal split (₹1,000 / 3 = ₹333.34 + ₹333.33 + ₹333.33) & selected subset
    buildEqualExpense(
      {
        id: 'demo-exp-5',
        trip_id: tripId,
        stop_id: 'demo-stop-mys',
        route_leg_id: null,
        title: 'Palace Audio Guide & Silk Demo (3p)',
        description: 'Uneven equal split demonstrating exact integer-paise remainder (+1p). Rohan opted out.',
        category: 'activity',
        amount_paise: 100_000, // ₹1,000.00
        currency: 'INR',
        paid_by: 'demo-user-priya',
        incurred_at: '2026-02-13T11:30:00.000Z',
        is_fixed_cost: false,
      },
      ['demo-user-aarav', 'demo-user-priya', 'demo-user-kabir']
    ),
    // Payer paid strictly for OTHER members (excluded from own share)
    buildEqualExpense(
      {
        id: 'demo-exp-6',
        trip_id: tripId,
        stop_id: 'demo-stop-mys',
        route_leg_id: null,
        title: 'Mysore Pak Gift Boxes (for Aarav & Kabir)',
        description: 'Rohan paid at Devaraja Market for boxes requested by Aarav and Kabir.',
        category: 'shopping',
        amount_paise: 160_000, // ₹1,600.00
        currency: 'INR',
        paid_by: 'demo-user-rohan',
        incurred_at: '2026-02-13T17:10:00.000Z',
        is_fixed_cost: false,
      },
      ['demo-user-aarav', 'demo-user-kabir']
    ),

    // Day 3 (Feb 14) — Transit before Meera joins, then Meera joins at 11:30Z!
    buildEqualExpense(
      {
        id: 'demo-exp-7',
        trip_id: tripId,
        stop_id: null,
        route_leg_id: 'demo-leg-2',
        title: 'Tempo Traveller Hire (MYS → Coorg)',
        description: 'Private cab transfer including highway toll. Meera met us directly at Coorg.',
        category: 'transport',
        amount_paise: 460_000, // ₹4,600.00
        currency: 'INR',
        paid_by: 'demo-user-kabir',
        incurred_at: '2026-02-14T08:00:00.000Z',
        is_fixed_cost: true,
      },
      initialFour
    ),
    buildEqualExpense(
      {
        id: 'demo-exp-8',
        trip_id: tripId,
        stop_id: 'demo-stop-coorg',
        route_leg_id: null,
        title: 'Madikeri Coffee Estate Cottage',
        description: 'All 5 travelers stayed together after Meera joined on Day 3.',
        category: 'stay',
        amount_paise: 1_350_000, // ₹13,500.00
        currency: 'INR',
        paid_by: 'demo-user-aarav',
        incurred_at: '2026-02-14T13:00:00.000Z',
        is_fixed_cost: true,
      },
      allFive
    ),
    buildEqualExpense(
      {
        id: 'demo-exp-9',
        trip_id: tripId,
        stop_id: 'demo-stop-coorg',
        route_leg_id: null,
        title: 'Kodava Estate Dinner & Coffee Tasting',
        description: 'Full 5-member welcome dinner for Meera.',
        category: 'food',
        amount_paise: 315_000, // ₹3,150.00
        currency: 'INR',
        paid_by: 'demo-user-meera',
        incurred_at: '2026-02-14T20:00:00.000Z',
        is_fixed_cost: false,
      },
      allFive
    ),

    // Day 4 (Feb 15) — Optional morning activity before Rohan leaves at 08:00Z
    buildEqualExpense(
      {
        id: 'demo-exp-10',
        trip_id: tripId,
        stop_id: 'demo-stop-coorg',
        route_leg_id: null,
        title: 'Dubare Rafting & Plantation Walk (3p)',
        description: 'Selected participants only (Priya, Kabir, Meera). Uneven split in integer paise.',
        category: 'activity',
        amount_paise: 260_000, // ₹2,600.00
        currency: 'INR',
        paid_by: 'demo-user-priya',
        incurred_at: '2026-02-15T06:45:00.000Z',
        is_fixed_cost: false,
      },
      ['demo-user-priya', 'demo-user-kabir', 'demo-user-meera']
    ),

    // After Rohan exits at 2026-02-15T08:00:00Z — Rohan automatically excluded!
    buildEqualExpense(
      {
        id: 'demo-exp-11',
        trip_id: tripId,
        stop_id: null,
        route_leg_id: 'demo-leg-3',
        title: 'Nilgiri Hill Bus Tickets (Coorg → Ooty)',
        description: '4 seats booked after Rohan departed early for Bengaluru.',
        category: 'transport',
        amount_paise: 248_000, // ₹2,480.00
        currency: 'INR',
        paid_by: 'demo-user-meera',
        incurred_at: '2026-02-15T10:15:00.000Z',
        is_fixed_cost: false,
      },
      finalFourAfterRohanLeft
    ),
    buildEqualExpense(
      {
        id: 'demo-exp-12',
        trip_id: tripId,
        stop_id: 'demo-stop-ooty',
        route_leg_id: null,
        title: 'Ooty Tea-Garden Boutique Stay',
        description: 'Overnight stay for the remaining 4 travelers (Rohan exited before Ooty).',
        category: 'stay',
        amount_paise: 683_000, // ₹6,830.00
        currency: 'INR',
        paid_by: 'demo-user-kabir',
        incurred_at: '2026-02-15T17:00:00.000Z',
        is_fixed_cost: true,
      },
      finalFourAfterRohanLeft
    ),
  ];

  // Reverse chronological order matching Supabase query order
  const expenses = builtEntries
    .map((entry) => entry.expense)
    .sort((a, b) => b.incurred_at.localeCompare(a.incurred_at));
  const shares = builtEntries.flatMap((entry) => entry.shares);

  return {
    trip,
    members,
    stops,
    subLocations,
    legs,
    expenses,
    shares,
    currentUserId: DEMO_CURRENT_USER_ID,
  };
}
