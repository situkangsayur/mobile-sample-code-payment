// Halaman penyedia (otorisasi binding / PIN pembayaran) dibuka di WebView.
// Saat penyedia mengarahkan ke deep link aplikasi (rumayshoacademy://...),
// navigasi dicegat dan URL dikembalikan ke pemanggil.
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../api/payment_api.dart';

class ProviderWebView extends StatefulWidget {
  const ProviderWebView({super.key, required this.url, required this.title, this.showDoneButton = false});
  final String url, title;
  final bool showDoneButton;

  /// Mengembalikan Uri deep link, atau null bila pengguna menutup halaman.
  static Future<Uri?> open(BuildContext context, String url, String title, {bool showDoneButton = false}) =>
      Navigator.of(context).push<Uri?>(MaterialPageRoute(
          builder: (_) => ProviderWebView(url: url, title: title, showDoneButton: showDoneButton)));

  @override
  State<ProviderWebView> createState() => _ProviderWebViewState();
}

class _ProviderWebViewState extends State<ProviderWebView> {
  late final WebViewController _c;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _c = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(NavigationDelegate(
        onPageFinished: (_) => setState(() => _loading = false),
        onNavigationRequest: (req) {
          if (req.url.startsWith(returnScheme)) {
            Navigator.of(context).pop(Uri.parse(req.url));
            return NavigationDecision.prevent;
          }
          return NavigationDecision.navigate;
        },
      ))
      ..loadRequest(Uri.parse(widget.url));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.title), actions: [
        if (widget.showDoneButton)
          TextButton(
              onPressed: () => Navigator.of(context).pop(null),
              style: TextButton.styleFrom(foregroundColor: Colors.white),
              child: const Text('Selesai')),
      ]),
      body: Stack(children: [
        WebViewWidget(controller: _c),
        if (_loading) const LinearProgressIndicator(),
      ]),
    );
  }
}
