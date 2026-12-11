// State aplikasi dan alur bayar. Aplikasi hanya bicara dengan backend Rumaysho;
// backend yang memanggil GoPay, DANA, OVO, BCA, BRI, dan CIMB Niaga.
import 'package:flutter/material.dart';

import 'api/payment_api.dart';
import 'providers.dart';
import 'screens/provider_webview.dart';
import 'screens/qris_screen.dart';
import 'screens/receipt_screen.dart';
import 'screens/va_screen.dart';

class AppState extends ChangeNotifier {
  final api = PaymentApi();
  final customerName = 'Abdullah';
  static const demoPhone = '081234567890';

  List<Course> courses = [];
  Map<String, WalletInfo> wallets = {};
  List<Order> orders = [];
  bool loading = false;

  WalletInfo? walletOf(ProviderSpec p) => wallets[p.code];

  Future<void> refresh() => _busy(() async {
        courses = await api.courses();
        await loadWallets();
        orders = await api.orders();
      });

  /// Saldo semua wallet dibaca paralel. Wallet yang gagal dibaca dilewati.
  Future<void> loadWallets() async {
    final res = await Future.wait(Providers.wallets.map((w) async {
      try {
        return await api.wallet(w.code);
      } catch (_) {
        return null;
      }
    }));
    wallets = {for (final w in res.whereType<WalletInfo>()) w.provider: w};
    notifyListeners();
  }

  /// Tautkan wallet: backend memberi URL halaman otorisasi penyedia, pengguna setuju,
  /// penyedia kembali ke rumayshoacademy://payment?authCode=..., backend menukar authCode jadi token.
  Future<bool> link(BuildContext context, ProviderSpec spec) async {
    try {
      final s = await api.startLink(spec.code, demoPhone);
      if (!context.mounted) return false;
      final uri = await ProviderWebView.open(context, s.redirectUrl, 'Hubungkan ${spec.name}');
      if (uri == null) return false;
      final w = await _busy(() => api.completeLink(spec.code, uri.queryParameters['authCode'], uri.queryParameters['state'] ?? s.state));
      wallets = {...wallets, spec.code: w};
      notifyListeners();
      if (context.mounted) toast(context, '${spec.name} terhubung · saldo ${rupiah(w.balance)}');
      return true;
    } catch (e) {
      if (context.mounted) toast(context, '$e');
      return false;
    }
  }

  Future<void> unlink(BuildContext context, ProviderSpec spec) async {
    await _busy(() => api.unlink(spec.code));
    await loadWallets();
    if (context.mounted) toast(context, 'Akun ${spec.name} dilepas');
  }

  Future<void> pay(BuildContext context, Course c, ProviderSpec spec) async {
    try {
      final o = await _busy(() => api.checkout(c.id, spec.method, customerName));
      if (!context.mounted) return;
      if (o.status == 'FAILED') return toast(context, 'Pembayaran gagal: ${o.error}');
      if (o.isVa || o.isQris) {
        final page = o.isVa ? VaScreen(orderId: o.id, initial: o) : QrisScreen(orderId: o.id, initial: o);
        Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => page));
        return;
      }
      if (o.redirectUrl != null) {
        // halaman PIN wallet; hasil akhir tetap dibaca dari backend
        await ProviderWebView.open(context, o.redirectUrl!, 'Konfirmasi ${spec.name}');
      }
      if (context.mounted) {
        Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => ReceiptScreen(orderId: o.id)));
      }
    } catch (e) {
      if (context.mounted) toast(context, '$e');
    }
  }

  void openOrder(BuildContext context, Order o) {
    final Widget page = o.status != 'PENDING'
        ? ReceiptScreen(orderId: o.id)
        : o.isVa
            ? VaScreen(orderId: o.id, initial: o)
            : o.isQris
                ? QrisScreen(orderId: o.id, initial: o)
                : ReceiptScreen(orderId: o.id);
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
  }

  /// Simulator m-banking (demo): bank membayar VA lalu memanggil backend seperti bank sungguhan.
  Future<void> simulateBankPayment(BuildContext context, Order o) async {
    final bank = Providers.byMethod(o.method).code;
    final sim = backendUrl.replaceFirst(':8787', ':9797');
    await ProviderWebView.open(context, '$sim/mock/bank?bank=$bank&va=${o.vaNumber}&amount=${o.amount}', 'Simulasi m-Banking',
        showDoneButton: true);
  }

  /// Demo: meniru pembeli yang memindai QR dari aplikasi bank/e-wallet lain.
  Future<void> simulateQrisScan(BuildContext context, Order o) async {
    final sim = backendUrl.replaceFirst(':8787', ':9797');
    await ProviderWebView.open(context, '$sim/mock/qris/pay?qr=${Uri.encodeComponent(o.qrContent ?? '')}', 'Simulasi scan QRIS',
        showDoneButton: true);
  }

  Future<T> _busy<T>(Future<T> Function() f) async {
    loading = true;
    notifyListeners();
    try {
      return await f();
    } finally {
      loading = false;
      notifyListeners();
    }
  }
}

void toast(BuildContext context, String msg) =>
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg), behavior: SnackBarBehavior.floating));

/// Akses AppState dari widget mana pun.
class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);
  static AppState of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
}
