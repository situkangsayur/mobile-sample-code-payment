// Klien API backend Rumaysho Pay. Aplikasi tidak memegang secret/private key SNAP;
// tanda tangan, token B2B, dan token wallet pengguna disimpan di server.
import 'dart:convert';

import 'package:http/http.dart' as http;

/// URL backend. Untuk demo di HP/emulator lewat USB:
///   adb reverse tcp:8787 tcp:8787 && adb reverse tcp:9797 tcp:9797
/// Ganti saat build: flutter run --dart-define=BACKEND_URL=https://api.contoh.id
const backendUrl = String.fromEnvironment('BACKEND_URL', defaultValue: 'http://127.0.0.1:8787');
const returnScheme = 'rumayshoacademy://';

class Course {
  final String id, title;
  final int price, lessons;
  Course.fromJson(Map<String, dynamic> j)
      : id = j['id'], title = j['title'], price = (j['price'] as num).toInt(), lessons = j['lessons'];
}

class WalletInfo {
  final String provider, name;
  final bool linked;
  final String? phone, error;
  final int? balance;
  WalletInfo.fromJson(Map<String, dynamic> j)
      : provider = j['provider'], name = j['name'], linked = j['linked'] == true,
        phone = j['phone'], error = j['error'], balance = (j['balance'] as num?)?.toInt();
}

class Order {
  final String id, title, method, status, createdAt;
  final int amount;
  final String? redirectUrl, error, vaBank, vaNumber, vaExpired, paidAt;
  // QRIS dinamis: qrContent adalah string EMVCo yang dirender menjadi gambar QR
  final String? qrContent, qrExpired, qrMerchant, qrNmid, qrIssuer;
  Order.fromJson(Map<String, dynamic> j)
      : id = j['id'], title = j['title'], method = j['method'], status = j['status'],
        amount = (j['amount'] as num).toInt(), redirectUrl = j['redirectUrl'], error = j['error'],
        createdAt = j['createdAt'] ?? '', paidAt = j['paidAt'],
        vaBank = j['va']?['bank'], vaNumber = j['va']?['number'], vaExpired = j['va']?['expiredDate'],
        qrContent = j['qris']?['content'], qrExpired = j['qris']?['expiredDate'], qrMerchant = j['qris']?['merchantName'],
        qrNmid = j['qris']?['nmid'], qrIssuer = j['qris']?['issuer'];
  bool get isVa => vaNumber != null;
  bool get isQris => qrContent != null;
  String methodLabel(String walletName) => isVa ? 'VA $vaBank' : isQris ? 'QRIS${qrIssuer != null ? ' · $qrIssuer' : ''}' : walletName;
}

class LinkStart {
  final String redirectUrl, state;
  LinkStart.fromJson(Map<String, dynamic> j) : redirectUrl = j['redirectUrl'], state = j['state'];
}

/// Satu baris log panggilan backend <-> penyedia (endpoint demo /api/debug/trace).
class TraceEntry {
  final int id, status;
  final String at, provider, dir, method, path, code, message;
  TraceEntry.fromJson(Map<String, dynamic> j)
      : id = j['id'], at = j['at'], provider = j['provider'] ?? '', dir = j['dir'], method = j['method'], path = j['path'],
        status = (j['status'] as num?)?.toInt() ?? 0, code = j['code'] ?? '', message = j['message'] ?? '';
}

class PaymentApi {
  PaymentApi({this.userId = 'demo-flutter'});
  final String userId; // demo; produksi pakai token login di header Authorization
  final _client = http.Client();

  Future<dynamic> _call(String method, String path, [Map<String, dynamic>? body]) async {
    final req = http.Request(method, Uri.parse('$backendUrl$path'))
      ..headers.addAll({'Content-Type': 'application/json', 'X-User-Id': userId});
    if (body != null) req.body = jsonEncode(body);
    final res = await http.Response.fromStream(await _client.send(req).timeout(const Duration(seconds: 30)));
    final data = res.body.isEmpty ? null : jsonDecode(res.body);
    if (res.statusCode >= 400) throw Exception(data is Map ? data['error'] : 'HTTP ${res.statusCode}');
    return data;
  }

  Future<List<Course>> courses() async =>
      (await _call('GET', '/api/courses') as List).map((e) => Course.fromJson(e)).toList();

  /// Status tautan + saldo satu wallet (backend memanggil balance inquiry / Get Pay Account).
  Future<WalletInfo> wallet(String provider) async => WalletInfo.fromJson(await _call('GET', '/api/wallets/$provider'));

  Future<LinkStart> startLink(String provider, String phone) async =>
      LinkStart.fromJson(await _call('POST', '/api/wallets/$provider/link', {'phone': phone}));

  Future<WalletInfo> completeLink(String provider, String? authCode, String state) async =>
      WalletInfo.fromJson(await _call('POST', '/api/wallets/$provider/link/complete', {'authCode': authCode ?? '', 'state': state}));

  Future<void> unlink(String provider) => _call('DELETE', '/api/wallets/$provider');

  Future<Order> checkout(String courseId, String method, String customerName) async =>
      Order.fromJson(await _call('POST', '/api/checkout', {'courseId': courseId, 'method': method, 'customerName': customerName}));

  Future<Order> order(String id) async => Order.fromJson(await _call('GET', '/api/orders/$id'));

  Future<List<Order>> orders() async =>
      (await _call('GET', '/api/orders') as List).map((e) => Order.fromJson(e)).toList();

  Future<List<TraceEntry>> trace() async =>
      (await _call('GET', '/api/debug/trace?limit=60') as List).map((e) => TraceEntry.fromJson(e)).toList();
}

String rupiah(int? v) {
  if (v == null) return '-';
  final s = v.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '.');
  return 'Rp$s';
}

const _bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/// Waktu ISO (UTC atau +07:00) ditampilkan dalam WIB, tidak bergantung zona waktu HP.
String formatWib(String? iso, {bool timeOnly = false}) {
  final t = DateTime.tryParse(iso ?? '');
  if (t == null) return iso ?? '-';
  final w = t.toUtc().add(const Duration(hours: 7));
  String two(int n) => n.toString().padLeft(2, '0');
  final hm = '${two(w.hour)}:${two(w.minute)}';
  return timeOnly ? '$hm:${two(w.second)}' : '${w.day} ${_bulan[w.month - 1]} ${w.year}, $hm';
}
