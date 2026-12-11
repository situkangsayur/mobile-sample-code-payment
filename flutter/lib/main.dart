// Aplikasi contoh Rumaysho Academy (Flutter): satu aplikasi dengan semua metode bayar,
// yaitu GoPay, DANA, OVO (tautkan akun, saldo, direct debit) dan VA BCA, BRI, CIMB Niaga (BI SNAP).
import 'package:flutter/material.dart';

import 'api/payment_api.dart';
import 'app_state.dart';
import 'providers.dart';
import 'screens/account_tab.dart';
import 'screens/api_log_sheet.dart';
import 'screens/checkout_screen.dart';
import 'widgets.dart';

void main() => runApp(RumayshoPayApp(state: AppState()..refresh()));

class RumayshoPayApp extends StatelessWidget {
  const RumayshoPayApp({super.key, required this.state});
  final AppState state;
  @override
  Widget build(BuildContext context) => AppScope(
        state: state,
        child: MaterialApp(
          title: 'Rumaysho Pay',
          debugShowCheckedModeBanner: false,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(seedColor: rumayshoTeal, primary: rumayshoTeal, surface: Colors.white),
            scaffoldBackgroundColor: bg,
            appBarTheme: const AppBarTheme(backgroundColor: Colors.white, surfaceTintColor: Colors.white),
          ),
          home: const HomeShell(),
        ),
      );
}

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int tab = 0;
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    return Scaffold(
      body: Stack(children: [
        IndexedStack(index: tab, children: const [HomeTab(), OrdersTab(), AccountTab()]),
        if (s.loading) const LinearProgressIndicator(),
      ]),
      bottomNavigationBar: NavigationBar(
        backgroundColor: Colors.white,
        selectedIndex: tab,
        onDestinationSelected: (i) {
          setState(() => tab = i);
          s.refresh();
        },
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Beranda'),
          NavigationDestination(icon: Icon(Icons.receipt_long_outlined), selectedIcon: Icon(Icons.receipt_long), label: 'Transaksi'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Akun'),
        ],
      ),
    );
  }
}

// ============================== Beranda ==============================
class HomeTab extends StatelessWidget {
  const HomeTab({super.key});
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final pending = s.orders.where((o) => o.status == 'PENDING' && (o.isVa || o.isQris)).firstOrNull;
    final top = MediaQuery.of(context).padding.top;
    return RefreshIndicator(
      onRefresh: s.refresh,
      child: ListView(padding: EdgeInsets.zero, children: [
        Stack(children: [
          Container(
            padding: EdgeInsets.fromLTRB(20, top + 12, 8, 84),
            decoration: const BoxDecoration(gradient: LinearGradient(colors: [rumayshoTeal, Color(0xFF0B564D)], begin: Alignment.topCenter, end: Alignment.bottomCenter)),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text("Assalamu'alaikum, ${s.customerName}", style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 20)),
                  const Text('Mau belajar apa hari ini?', style: TextStyle(color: Colors.white70)),
                ]),
              ),
              IconButton(tooltip: 'Log API', onPressed: () => showApiLog(context), icon: const Icon(Icons.code, color: Colors.white)),
              IconButton(tooltip: 'Muat ulang', onPressed: s.refresh, icon: const Icon(Icons.refresh, color: Colors.white)),
            ]),
          ),
          // Kartu dompet: saldo semua wallet tertaut dalam satu baris
          Padding(
            padding: EdgeInsets.fromLTRB(16, top + 92, 16, 0),
            child: Card(
              color: Colors.white,
              elevation: 4,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Padding(padding: EdgeInsets.only(left: 14, bottom: 6), child: Text('Dompet tertaut', style: TextStyle(fontSize: 12, color: Colors.grey))),
                  IntrinsicHeight(
                    child: Row(children: [
                      for (var i = 0; i < Providers.wallets.length; i++) ...[
                        if (i > 0) const VerticalDivider(width: 1, color: Color(0xFFE6E6E6)),
                        Expanded(child: _WalletMini(Providers.wallets[i])),
                      ],
                    ]),
                  ),
                ]),
              ),
            ),
          ),
        ]),
        if (pending != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Card(
              color: const Color(0xFFFFF4DE),
              elevation: 0,
              child: ListTile(
                onTap: () => s.openOrder(context, pending),
                leading: const Icon(Icons.schedule, color: pendingColor),
                title: Text('Menunggu pembayaran ${rupiah(pending.amount)}', style: const TextStyle(fontWeight: FontWeight.w600)),
                subtitle: Text('${pending.isVa ? 'VA ${pending.vaBank}' : 'QRIS'} · ${pending.title}', maxLines: 1, overflow: TextOverflow.ellipsis),
                trailing: const Icon(Icons.chevron_right),
              ),
            ),
          ),
        const Padding(padding: EdgeInsets.fromLTRB(16, 20, 16, 6), child: Text('Kelas pilihan', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18))),
        for (var i = 0; i < s.courses.length; i++) _CourseCard(s.courses[i], courseColors[i % courseColors.length]),
        const SizedBox(height: 16),
      ]),
    );
  }
}

class _WalletMini extends StatelessWidget {
  const _WalletMini(this.spec);
  final ProviderSpec spec;
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final w = s.walletOf(spec);
    final linked = w?.linked == true;
    return InkWell(
      onTap: () => linked ? s.refresh() : s.link(context, spec),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        child: Column(children: [
          ProviderLogo(spec, size: 34),
          const SizedBox(height: 4),
          Text(linked ? rupiah(w!.balance) : 'Hubungkan',
              maxLines: 1,
              style: TextStyle(fontWeight: linked ? FontWeight.bold : FontWeight.w600, fontSize: linked ? 14 : 13, color: linked ? null : spec.color)),
          Text(spec.name, style: const TextStyle(fontSize: 11, color: Colors.grey)),
        ]),
      ),
    );
  }
}

class _CourseCard extends StatelessWidget {
  const _CourseCard(this.c, this.color);
  final Course c;
  final Color color;
  @override
  Widget build(BuildContext context) => Card(
        color: Colors.white,
        elevation: 0,
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 5),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CheckoutScreen(course: c))),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(children: [
              Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(10)),
                child: const Icon(Icons.menu_book, color: Colors.white, size: 30),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(c.title, maxLines: 2, style: const TextStyle(fontWeight: FontWeight.w600)),
                  Text('${c.lessons} materi · video & e-book', style: const TextStyle(fontSize: 12, color: Colors.grey)),
                  Text(rupiah(c.price), style: const TextStyle(fontWeight: FontWeight.bold, color: rumayshoTeal)),
                ]),
              ),
            ]),
          ),
        ),
      );
}

// ============================== Transaksi ==============================
class OrdersTab extends StatelessWidget {
  const OrdersTab({super.key});
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    return SafeArea(
      child: ListView(padding: const EdgeInsets.all(16), children: [
        const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Riwayat transaksi', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 22))),
        if (s.orders.isEmpty) const Text('Belum ada transaksi.', style: TextStyle(color: Colors.grey)),
        for (final o in s.orders)
          Card(
            color: Colors.white,
            elevation: 0,
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () => s.openOrder(context, o),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(children: [
                  ProviderLogo(Providers.byMethod(o.method)),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(formatWib(o.createdAt), style: const TextStyle(fontSize: 12, color: Colors.grey))),
                        StatusChip(o.status),
                      ]),
                      Text(o.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                      Row(children: [
                        Expanded(child: Text(o.methodLabel(Providers.byMethod(o.method).name), style: const TextStyle(fontSize: 12, color: Colors.grey))),
                        Text(rupiah(o.amount), style: const TextStyle(fontWeight: FontWeight.bold)),
                      ]),
                    ]),
                  ),
                ]),
              ),
            ),
          ),
      ]),
    );
  }
}
