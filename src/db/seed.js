import bcrypt from 'bcrypt';
import { count } from 'drizzle-orm';
import { db, pool } from './index.js';
import {
  users,
  categories,
  items,
  itemImages,
  availabilityBlocks,
  bookings,
  reviews,
  notifications,
} from './schema.js';
import { env } from '../config/env.js';

function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function seed() {
  console.log('🌱 Starting Lendora idempotent seed...');

  const [{ value: existingUsers }] = await db.select({ value: count() }).from(users);
  if (existingUsers > 0) {
    console.log('ℹ️  Database already seeded. Skipping.');
    await pool.end();
    return;
  }

  const adminHash = await bcrypt.hash('Admin@12345', env.bcryptRounds);
  const userHash = await bcrypt.hash('Lendora@123', env.bcryptRounds);

  // 1. Users: 1 Admin, 3 Listers, 3 Renters
  const insertedUsers = await db
    .insert(users)
    .values([
      { name: 'Lendora Admin', email: 'admin@lendora.test', passwordHash: adminHash, role: 'admin', phone: '+8801700000001' },
      { name: 'Aria Rahman', email: 'aria@lendora.test', passwordHash: userHash, role: 'lister', phone: '+8801700000002' },
      { name: 'Liam Karim', email: 'liam@lendora.test', passwordHash: userHash, role: 'lister', phone: '+8801700000003' },
      { name: 'Maya Hossain', email: 'maya@lendora.test', passwordHash: userHash, role: 'lister', phone: '+8801700000004' },
      { name: 'Noah Siddiqui', email: 'noah@lendora.test', passwordHash: userHash, role: 'renter', phone: '+8801700000005' },
      { name: 'Zara Chowdhury', email: 'zara@lendora.test', passwordHash: userHash, role: 'renter', phone: '+8801700000006' },
      { name: 'Tariq Mahmud', email: 'tariq@lendora.test', passwordHash: userHash, role: 'renter', phone: '+8801700000007' },
    ])
    .returning();

  const [, aria, liam, maya, noah, zara, tariq] = insertedUsers;

  // 2. Categories (8 from spec)
  const insertedCategories = await db
    .insert(categories)
    .values([
      { name: 'Electronics', slug: 'electronics', icon: 'Cpu' },
      { name: 'Cameras', slug: 'cameras', icon: 'Camera' },
      { name: 'Tools', slug: 'tools', icon: 'Wrench' },
      { name: 'Party & Events', slug: 'party-events', icon: 'PartyPopper' },
      { name: 'Sports & Outdoors', slug: 'sports-outdoors', icon: 'Tent' },
      { name: 'Fashion', slug: 'fashion', icon: 'Shirt' },
      { name: 'Musical Instruments', slug: 'musical-instruments', icon: 'Music' },
      { name: 'Home & Garden', slug: 'home-garden', icon: 'Home' },
    ])
    .returning();

  const catMap = Object.fromEntries(insertedCategories.map((c) => [c.slug, c.id]));

  // 3. Items (16 rich listings)
  const itemsSeed = [
    {
      ownerId: aria.id,
      categoryId: catMap['cameras'],
      title: 'Sony FX3 Full-Frame Cinema Camera',
      description: '4K 120fps full-frame cinema camera with XLR handle, 2x CFexpress cards, and 3 NP-FZ100 batteries. Ideal for indie films and commercial shoots.',
      pricePerDay: '65.00',
      location: 'Dhaka, Banani',
      img: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: aria.id,
      categoryId: catMap['cameras'],
      title: 'DJI Mavic 3 Pro Cine Drone',
      description: 'Tri-camera Hasselblad drone with RC Pro controller, ND filter set, and 3 intelligent flight batteries (up to 43 min flight time each).',
      pricePerDay: '55.00',
      location: 'Dhaka, Gulshan',
      img: 'https://images.unsplash.com/photo-1473968512647-3e447244af8f?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: liam.id,
      categoryId: catMap['tools'],
      title: 'DeWalt 20V MAX Brushless Hammer Drill & Driver Kit',
      description: 'Heavy-duty cordless drill and impact driver combo with two 5.0Ah batteries, fast charger, and 40-piece bit set.',
      pricePerDay: '18.00',
      location: 'Dhaka, Dhanmondi',
      img: 'https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: liam.id,
      categoryId: catMap['tools'],
      title: 'Bosch Self-Leveling Green Beam Laser Level',
      description: '360-degree green laser level with heavy-duty tripod and hard carrying case. Great for interior renovation and tiling.',
      pricePerDay: '22.00',
      location: 'Dhaka, Mirpur',
      img: 'https://images.unsplash.com/photo-1581147036324-c17ac41dfa6c?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: maya.id,
      categoryId: catMap['party-events'],
      title: 'JBL PartyBox 310 Portable PA Speaker',
      description: '240W powerful Bluetooth party speaker with dynamic light show, wireless microphone, and 18-hour battery life.',
      pricePerDay: '30.00',
      location: 'Dhaka, Uttara',
      img: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: maya.id,
      categoryId: catMap['party-events'],
      title: 'Epson 4K Home & Event Projector + 120" Screen',
      description: 'Ultra-bright 3000-lumen projector with collapsible 120-inch outdoor/indoor tripod screen and HDMI cables.',
      pricePerDay: '40.00',
      location: 'Dhaka, Bashundhara',
      img: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: aria.id,
      categoryId: catMap['electronics'],
      title: 'Apple MacBook Pro 16" M3 Max (Video Editing Rig)',
      description: 'Pre-configured with DaVinci Resolve Studio and Adobe Creative Cloud ready for on-set DIT or heavy 4K rendering.',
      pricePerDay: '75.00',
      location: 'Dhaka, Banani',
      img: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: liam.id,
      categoryId: catMap['electronics'],
      title: 'Pioneer DJ DDJ-FLX6 4-Channel DJ Controller',
      description: 'Club-style 4-deck DJ controller compatible with Rekordbox and Serato DJ Pro, includes padded flight case.',
      pricePerDay: '38.00',
      location: 'Dhaka, Dhanmondi',
      img: 'https://images.unsplash.com/photo-1571266028243-3716f02d2d2e?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: maya.id,
      categoryId: catMap['sports-outdoors'],
      title: '4-Person Waterproof All-Season Camping Tent',
      description: 'Lightweight aluminum-pole dome tent with rainfly, 2 sleeping pads, and rechargeable LED lantern.',
      pricePerDay: '24.00',
      location: 'Sylhet, Zindabazar',
      img: 'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: liam.id,
      categoryId: catMap['sports-outdoors'],
      title: 'Trek Marlin 7 Mountain Bike (Large)',
      description: '29-inch trail-ready MTB with RockShox suspension fork, hydraulic disc brakes, helmet, and U-lock included.',
      pricePerDay: '20.00',
      location: 'Chattogram, Nasirabad',
      img: 'https://images.unsplash.com/photo-1576435728678-68d0fbf94e91?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: maya.id,
      categoryId: catMap['fashion'],
      title: 'Designer Embroidered Wedding Sherwani (Size M/L)',
      description: 'Hand-crafted ivory silk sherwani with matching stole and mojari. Professionally dry-cleaned before every rental.',
      pricePerDay: '45.00',
      location: 'Dhaka, Gulshan',
      img: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: aria.id,
      categoryId: catMap['fashion'],
      title: 'Evening Couture Emerald Gown (Size S/M)',
      description: 'Floor-length satin evening gown with subtle sequin detailing, ideal for galas, receptions, and editorial shoots.',
      pricePerDay: '35.00',
      location: 'Dhaka, Banani',
      img: 'https://images.unsplash.com/photo-1566174053879-31528523f8ae?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: liam.id,
      categoryId: catMap['musical-instruments'],
      title: 'Fender Player Stratocaster Electric Guitar + Amp',
      description: 'Sunburst Fender Stratocaster with Fender Mustang LT25 modeling amp, gig bag, strap, and braided instrument cable.',
      pricePerDay: '28.00',
      location: 'Dhaka, Mohammadpur',
      img: 'https://images.unsplash.com/photo-1510915361894-db8b60106cb1?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: aria.id,
      categoryId: catMap['musical-instruments'],
      title: 'Yamaha P-125 88-Key Weighted Digital Piano',
      description: 'Full 88-key graded hammer standard digital piano with sustain pedal, X-stand, and padded travel case.',
      pricePerDay: '32.00',
      location: 'Dhaka, Uttara',
      img: 'https://images.unsplash.com/photo-1520523839897-bd0b52f945a0?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: maya.id,
      categoryId: catMap['home-garden'],
      title: 'Karcher K5 High-Pressure Washer (2000 PSI)',
      description: 'Powerful electric pressure washer with patio cleaner attachment and 25ft high-pressure hose for driveways and cars.',
      pricePerDay: '19.00',
      location: 'Dhaka, Bashundhara',
      img: 'https://images.unsplash.com/photo-1558904541-efa843a96f01?auto=format&fit=crop&w=900&q=80',
    },
    {
      ownerId: liam.id,
      categoryId: catMap['home-garden'],
      title: 'Bissell SpotClean Pro Carpet & Upholstery Cleaner',
      description: 'Deep-clean portable carpet and sofa extractor, comes with 1 bottle of cleaning formula.',
      pricePerDay: '15.00',
      location: 'Dhaka, Dhanmondi',
      img: 'https://images.unsplash.com/photo-1581578731548-c64642725951?auto=format&fit=crop&w=900&q=80',
    },
  ];

  const insertedItems = await db
    .insert(items)
    .values(
      itemsSeed.map(({ img, ...item }) => ({
        ...item,
        status: 'active',
      }))
    )
    .returning();

  await db.insert(itemImages).values(
    insertedItems.map((item, idx) => ({
      itemId: item.id,
      imageUrl: itemsSeed[idx].img,
      isPrimary: true,
    }))
  );

  // 4. Availability block on Sony FX3
  const today = new Date();
  await db.insert(availabilityBlocks).values([
    {
      itemId: insertedItems[0].id,
      startDate: addDays(today, 15),
      endDate: addDays(today, 17),
      reason: 'Owner personal shoot',
    },
  ]);

  // 5. Bookings in all 6 statuses
  const insertedBookings = await db
    .insert(bookings)
    .values([
      // Completed (past)
      {
        itemId: insertedItems[0].id,
        renterId: noah.id,
        startDate: addDays(today, -10),
        endDate: addDays(today, -8),
        totalDays: 3,
        subtotal: '195.00',
        serviceFee: '9.75',
        totalPrice: '204.75',
        status: 'completed',
        note: 'Short documentary shoot in Old Dhaka',
      },
      // Ongoing (current)
      {
        itemId: insertedItems[2].id,
        renterId: zara.id,
        startDate: addDays(today, -1),
        endDate: addDays(today, 1),
        totalDays: 3,
        subtotal: '54.00',
        serviceFee: '2.70',
        totalPrice: '56.70',
        status: 'ongoing',
        note: 'Home shelving installation',
      },
      // Confirmed (upcoming)
      {
        itemId: insertedItems[1].id,
        renterId: tariq.id,
        startDate: addDays(today, 5),
        endDate: addDays(today, 7),
        totalDays: 3,
        subtotal: '165.00',
        serviceFee: '8.25',
        totalPrice: '173.25',
        status: 'confirmed',
        note: 'Weekend travel vlog',
      },
      // Pending
      {
        itemId: insertedItems[4].id,
        renterId: noah.id,
        startDate: addDays(today, 10),
        endDate: addDays(today, 11),
        totalDays: 2,
        subtotal: '60.00',
        serviceFee: '3.00',
        totalPrice: '63.00',
        status: 'pending',
        note: 'Rooftop birthday gathering',
      },
      // Rejected
      {
        itemId: insertedItems[6].id,
        renterId: zara.id,
        startDate: addDays(today, 2),
        endDate: addDays(today, 4),
        totalDays: 3,
        subtotal: '225.00',
        serviceFee: '11.25',
        totalPrice: '236.25',
        status: 'rejected',
        note: 'Need for editing sprint',
      },
      // Cancelled
      {
        itemId: insertedItems[8].id,
        renterId: tariq.id,
        startDate: addDays(today, 20),
        endDate: addDays(today, 22),
        totalDays: 3,
        subtotal: '72.00',
        serviceFee: '3.60',
        totalPrice: '75.60',
        status: 'cancelled',
        note: 'Trip postponed',
      },
    ])
    .returning();

  // 6. Review on completed booking
  await db.insert(reviews).values([
    {
      bookingId: insertedBookings[0].id,
      itemId: insertedItems[0].id,
      reviewerId: noah.id,
      rating: 5,
      comment: 'Flawless Sony FX3 kit! Batteries were 100% charged and Aria gave a great quick walkthrough.',
    },
  ]);

  // 7. Sample notifications
  await db.insert(notifications).values([
    {
      userId: maya.id,
      type: 'BOOKING_REQUESTED',
      message: `${noah.name} requested to rent "${insertedItems[4].title}".`,
      link: '/my-bookings',
      isRead: false,
    },
    {
      userId: tariq.id,
      type: 'BOOKING_CONFIRMED',
      message: `Your booking for "${insertedItems[1].title}" has been confirmed!`,
      link: '/my-bookings',
      isRead: false,
    },
  ]);

  console.log('✅ Seed completed successfully!');
  console.log('   Admin:  admin@lendora.test / Admin@12345');
  console.log('   Lister: aria@lendora.test  / Lendora@123');
  console.log('   Renter: noah@lendora.test  / Lendora@123');
  await pool.end();
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
