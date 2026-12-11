package com.rumayshoacademy.pay

import android.annotation.SuppressLint
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

val RumayshoTeal = Color(0xFF0F6E63)
private val Paid = Color(0xFF1B9E4B)
private val Pending = Color(0xFFB7791F)
private val Failed = Color(0xFFC62828)
private val Bg = Color(0xFFF4F6F6)
private val courseColors = listOf(Color(0xFF0F6E63), Color(0xFF6D4C9F), Color(0xFFB45F06), Color(0xFF1565C0))

private fun ProviderSpec.brand() = Color(color)
private fun ProviderSpec.label() = if (kind == Kind.VA) "VA $name" else name

@Composable
fun RumayshoPayApp(vm: PayViewModel) {
    val snackbar = remember { SnackbarHostState() }
    var showLog by remember { mutableStateOf(false) }
    LaunchedEffect(vm.message) { vm.message?.let { snackbar.showSnackbar(it); vm.message = null } }

    MaterialTheme(colorScheme = lightColorScheme(primary = RumayshoTeal, background = Bg, surface = Color.White)) {
        Box(Modifier.fillMaxSize().background(Bg)) {
            when (val s = vm.screen) {
                Screen.Tabs -> TabsScreen(vm, snackbar) { showLog = true }
                is Screen.Checkout -> CheckoutScreen(vm, s.course)
                is Screen.Web -> ProviderWeb(vm, s)
                is Screen.Va -> VaScreen(vm)
                is Screen.Qris -> QrisScreen(vm)
                is Screen.Receipt -> ReceiptScreen(vm)
            }
            if (vm.screen !is Screen.Tabs) SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = 90.dp))
            if (vm.loading) LinearProgressIndicator(Modifier.fillMaxWidth().align(Alignment.TopCenter).statusBarsPadding())
        }
        if (showLog) ApiLogSheet(vm) { showLog = false }
    }
}

// ============================== Tab utama ==============================
@Composable
private fun TabsScreen(vm: PayViewModel, snackbar: SnackbarHostState, openLog: () -> Unit) {
    Scaffold(
        containerColor = Bg,
        snackbarHost = { SnackbarHost(snackbar) },
        bottomBar = {
            NavigationBar(containerColor = Color.White) {
                listOf(Triple(Tab.HOME, "Beranda", Icons.Default.Home), Triple(Tab.ORDERS, "Transaksi", Icons.AutoMirrored.Filled.ReceiptLong),
                    Triple(Tab.ACCOUNT, "Akun", Icons.Default.Person)).forEach { (t, label, icon) ->
                    NavigationBarItem(selected = vm.tab == t, onClick = { vm.tab = t; vm.refresh() }, icon = { Icon(icon, null) }, label = { Text(label) })
                }
            }
        },
    ) { pad ->
        Box(Modifier.padding(pad)) {
            when (vm.tab) {
                Tab.HOME -> HomeTab(vm, openLog)
                Tab.ORDERS -> OrdersTab(vm)
                Tab.ACCOUNT -> AccountTab(vm, openLog)
            }
        }
    }
}

@Composable
private fun HomeTab(vm: PayViewModel, openLog: () -> Unit) {
    LazyColumn(contentPadding = PaddingValues(bottom = 16.dp)) {
        item {
            Box {
                Column(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(RumayshoTeal, Color(0xFF0B564D))))
                    .statusBarsPadding().padding(start = 20.dp, end = 8.dp, top = 12.dp, bottom = 84.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Assalamu'alaikum, ${vm.customerName}", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                            Text("Mau belajar apa hari ini?", color = Color.White.copy(.85f))
                        }
                        IconButton(onClick = openLog) { Icon(Icons.Default.Code, "Log API", tint = Color.White) }
                        IconButton(onClick = { vm.refresh() }) { Icon(Icons.Default.Refresh, "Muat ulang", tint = Color.White) }
                    }
                }
                // Kartu dompet: saldo semua wallet tertaut dalam satu baris
                Card(Modifier.padding(horizontal = 16.dp).padding(top = 92.dp).fillMaxWidth().statusBarsPadding(),
                    elevation = CardDefaults.cardElevation(4.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                    Column(Modifier.padding(vertical = 12.dp)) {
                        Text("Dompet tertaut", fontSize = 12.sp, color = Color.Gray, modifier = Modifier.padding(start = 14.dp, bottom = 6.dp))
                        Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp)) {
                            Providers.WALLETS.forEachIndexed { i, w ->
                                if (i > 0) Box(Modifier.width(1.dp).height(56.dp).background(Color(0xFFE6E6E6)).align(Alignment.CenterVertically))
                                WalletMini(vm, w, Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }
        val pending = vm.orders.firstOrNull { it.status == "PENDING" && (it.va != null || it.qris != null) }
        if (pending != null) item {
            Card(onClick = { vm.openOrder(pending) }, modifier = Modifier.padding(16.dp, 12.dp, 16.dp, 0.dp).fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF4DE))) {
                Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Schedule, null, tint = Pending)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text("Menunggu pembayaran ${rupiah(pending.amount)}", fontWeight = FontWeight.SemiBold)
                        Text("${if (pending.va != null) "VA ${pending.va.bank}" else "QRIS"} · ${pending.title}", fontSize = 12.sp, color = Color.Gray, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Icon(Icons.Default.ChevronRight, null)
                }
            }
        }
        item { Text("Kelas pilihan", fontWeight = FontWeight.Bold, fontSize = 18.sp, modifier = Modifier.padding(start = 16.dp, top = 20.dp, bottom = 6.dp)) }
        items(vm.courses.size) { i -> CourseCard(vm.courses[i], courseColors[i % courseColors.size]) { vm.openCheckout(vm.courses[i]) } }
    }
}

@Composable
private fun WalletMini(vm: PayViewModel, spec: ProviderSpec, modifier: Modifier) {
    val w = vm.walletOf(spec)
    Column(modifier.clickable { if (w?.linked != true) vm.link(spec) else vm.refresh() }.padding(horizontal = 8.dp, vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally) {
        ProviderLogo(spec, size = 34)
        Spacer(Modifier.height(4.dp))
        if (w?.linked == true) {
            Text(rupiah(w.balance), fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1)
            Text(spec.name, fontSize = 11.sp, color = Color.Gray)
        } else {
            Text("Hubungkan", fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = spec.brand())
            Text(spec.name, fontSize = 11.sp, color = Color.Gray)
        }
    }
}

@Composable
private fun CourseCard(c: Course, color: Color, onClick: () -> Unit) {
    Card(onClick = onClick, modifier = Modifier.padding(horizontal = 16.dp, vertical = 5.dp).fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(64.dp).clip(RoundedCornerShape(10.dp)).background(color), contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Filled.MenuBook, null, tint = Color.White, modifier = Modifier.size(30.dp))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(c.title, fontWeight = FontWeight.SemiBold, maxLines = 2)
                Text("${c.lessons} materi · video & e-book", fontSize = 12.sp, color = Color.Gray)
                Text(rupiah(c.price), fontWeight = FontWeight.Bold, color = RumayshoTeal)
            }
        }
    }
}

// ============================== Checkout ==============================
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CheckoutScreen(vm: PayViewModel, c: Course) {
    BackHandler { vm.back() }
    val sel = vm.selected
    val selWallet = sel?.let { vm.walletOf(it) }
    Scaffold(
        containerColor = Bg,
        topBar = { TopAppBar(title = { Text("Checkout") }, navigationIcon = { IconButton(onClick = vm::back) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) } }) },
        bottomBar = {
            Surface(shadowElevation = 8.dp, color = Color.White) {
                Row(Modifier.navigationBarsPadding().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Total tagihan", fontSize = 12.sp, color = Color.Gray)
                        Text(rupiah(c.price), fontWeight = FontWeight.Bold, fontSize = 20.sp)
                    }
                    when {
                        sel == null -> Button(onClick = {}, enabled = false) { Text("Pilih metode") }
                        sel.kind == Kind.VA -> Button(onClick = { vm.pay(c) }, enabled = !vm.loading) { Text("Bayar via VA ${sel.name}") }
                        sel.kind == Kind.QRIS -> Button(onClick = { vm.pay(c) }, enabled = !vm.loading) { Text("Tampilkan QRIS") }
                        selWallet?.linked != true -> Button(onClick = { vm.link(sel, resume = c) }, colors = ButtonDefaults.buttonColors(containerColor = sel.brand())) { Text("Hubungkan ${sel.name}") }
                        (selWallet.balance ?: 0) < c.price -> Button(onClick = {}, enabled = false) { Text("Saldo tidak cukup") }
                        else -> Button(onClick = { vm.pay(c) }, enabled = !vm.loading) { Text("Bayar dengan ${sel.name}") }
                    }
                }
            }
        },
    ) { pad ->
        Column(Modifier.padding(pad).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Section("Kelas") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(52.dp).clip(RoundedCornerShape(10.dp)).background(RumayshoTeal), contentAlignment = Alignment.Center) {
                        Icon(Icons.AutoMirrored.Filled.MenuBook, null, tint = Color.White)
                    }
                    Spacer(Modifier.width(12.dp))
                    Column { Text(c.title, fontWeight = FontWeight.SemiBold); Text("${c.lessons} materi · akses selamanya", fontSize = 12.sp, color = Color.Gray) }
                }
            }
            Section("Dompet digital") {
                Providers.WALLETS.forEach { spec ->
                    val w = vm.walletOf(spec)
                    val sub = when {
                        w?.linked != true -> "Belum terhubung · ketuk untuk menghubungkan" to Color.Gray
                        (w.balance ?: 0) >= c.price -> "Saldo ${rupiah(w.balance)}" to Paid
                        else -> "Saldo ${rupiah(w.balance)} · kurang ${rupiah(c.price - (w.balance ?: 0))}" to Failed
                    }
                    MethodRow(spec, spec.name, sub.first, sub.second, selected = sel == spec) { vm.selected = spec }
                }
            }
            Section("QRIS") {
                MethodRow(Providers.QRIS, "QRIS", "Scan dari aplikasi bank atau e-wallet apa pun", Color.Gray, selected = sel == Providers.QRIS) { vm.selected = Providers.QRIS }
            }
            Section("Virtual Account") {
                Providers.BANKS.forEach { spec ->
                    MethodRow(spec, "VA ${spec.name}", "Dicek otomatis setelah bayar", Color.Gray, selected = sel == spec) { vm.selected = spec }
                }
            }
            Section("Rincian pembayaran") {
                KeyValue("Harga kelas", rupiah(c.price))
                KeyValue("Biaya layanan", rupiah(0))
                HorizontalDivider(Modifier.padding(vertical = 6.dp))
                KeyValue("Total", rupiah(c.price), bold = true)
            }
            sel?.let {
                Text(when (it.kind) {
                    Kind.WALLET -> "PIN ${it.name} dimasukkan di halaman ${it.name}. Rumaysho Academy tidak pernah melihat PIN kamu."
                    Kind.QRIS -> "QR berlaku 15 menit untuk satu kali bayar. Nominal sudah terisi saat dipindai."
                    Kind.VA -> "Pembayaran dicek otomatis setelah bank mengirim notifikasi. Tidak perlu unggah bukti transfer."
                },
                    fontSize = 12.sp, color = Color.Gray)
            }
        }
    }
}

@Composable
private fun MethodRow(spec: ProviderSpec, title: String, sub: String, subColor: Color, selected: Boolean, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable(onClick = onClick)
        .border(1.dp, if (selected) spec.brand() else Color.Transparent, RoundedCornerShape(10.dp)).padding(8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        ProviderLogo(spec)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(sub, fontSize = 12.sp, color = subColor)
        }
        RadioButton(selected = selected, onClick = onClick, colors = RadioButtonDefaults.colors(selectedColor = spec.brand()))
    }
}

// ============================== Virtual Account ==============================
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun VaScreen(vm: PayViewModel) {
    BackHandler { vm.back() }
    val o = vm.current ?: return
    val va = o.va ?: return
    val spec = Providers.byMethod(o.method)
    val clip = LocalClipboardManager.current
    var remaining by remember { mutableLongStateOf(0L) }
    LaunchedEffect(va.expiredDate) {
        val end = parseTime(va.expiredDate, "Asia/Jakarta")
        while (true) { remaining = (end - System.currentTimeMillis()).coerceAtLeast(0); delay(1000) }
    }
    Scaffold(containerColor = Bg, topBar = {
        TopAppBar(title = { Text("Menunggu Pembayaran") }, navigationIcon = { IconButton(onClick = vm::back) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) } })
    }) { pad ->
        Column(Modifier.padding(pad).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFFF4DE)), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp)) {
                    Text("Selesaikan pembayaran dalam", fontSize = 12.sp, color = Color.Gray)
                    Text(countdown(remaining), fontWeight = FontWeight.Bold, fontSize = 22.sp, color = Pending)
                    Text("Batas akhir ${formatTime(va.expiredDate, "Asia/Jakarta")} WIB", fontSize = 12.sp, color = Color.Gray)
                }
            }
            Section(null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ProviderLogo(spec)
                    Spacer(Modifier.width(10.dp))
                    Text("Virtual Account ${va.bank}", fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    StatusChip(o.status)
                }
                Spacer(Modifier.height(12.dp))
                Text("Nomor Virtual Account", fontSize = 12.sp, color = Color.Gray)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(va.number.chunked(4).joinToString(" "), fontSize = 20.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, maxLines = 1, modifier = Modifier.weight(1f))
                    TextButton(onClick = { clip.setText(AnnotatedString(va.number)); vm.message = "Nomor VA disalin" }) { Icon(Icons.Default.ContentCopy, null); Text(" Salin") }
                }
                Spacer(Modifier.height(6.dp))
                Text("Total pembayaran", fontSize = 12.sp, color = Color.Gray)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(rupiah(o.amount), fontSize = 20.sp, fontWeight = FontWeight.Bold, color = RumayshoTeal, modifier = Modifier.weight(1f))
                    TextButton(onClick = { clip.setText(AnnotatedString(o.amount.toString())); vm.message = "Nominal disalin" }) { Icon(Icons.Default.ContentCopy, null); Text(" Salin") }
                }
                Text("Transfer tepat sesuai nominal. Nominal berbeda akan ditolak bank.", fontSize = 11.sp, color = Color.Gray)
            }
            Text("Cara pembayaran", fontWeight = FontWeight.Bold)
            spec.instructions.forEachIndexed { i, ins -> InstructionCard(ins, va.number, o.amount, expanded0 = i == 0) }
            OutlinedButton(onClick = { vm.simulateBankPayment(o) }, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Default.PhoneAndroid, null); Text("  Simulasi bayar dari m-banking (demo)")
            }
            Text("Halaman ini berpindah otomatis setelah pembayaran diterima.", fontSize = 12.sp, color = Color.Gray, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun InstructionCard(ins: Instruction, va: String, amount: Long, expanded0: Boolean) {
    var expanded by remember { mutableStateOf(expanded0) }
    Card(colors = CardDefaults.cardColors(containerColor = Color.White), modifier = Modifier.fillMaxWidth().animateContentSize()) {
        Row(Modifier.clickable { expanded = !expanded }.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(ins.channel, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            Icon(if (expanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore, null)
        }
        if (expanded) Column(Modifier.padding(start = 14.dp, end = 14.dp, bottom = 14.dp)) {
            ins.steps.forEachIndexed { i, s ->
                Row(Modifier.padding(vertical = 3.dp)) {
                    Text("${i + 1}.", modifier = Modifier.width(22.dp), color = Color.Gray)
                    Text(s.replace("{va}", va).replace("{amount}", rupiah(amount)), fontSize = 13.sp)
                }
            }
        }
    }
}

// ============================== QRIS ==============================
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun QrisScreen(vm: PayViewModel) {
    BackHandler { vm.back() }
    val o = vm.current ?: return
    val q = o.qris ?: return
    val qr = remember(q.content) { qrBitmap(q.content, 720) }
    var remaining by remember { mutableLongStateOf(0L) }
    LaunchedEffect(q.expiredDate) {
        val end = parseTime(q.expiredDate, "Asia/Jakarta")
        while (true) { remaining = (end - System.currentTimeMillis()).coerceAtLeast(0); delay(1000) }
    }
    Scaffold(containerColor = Bg, topBar = {
        TopAppBar(title = { Text("Bayar dengan QRIS") }, navigationIcon = { IconButton(onClick = vm::back) { Icon(Icons.AutoMirrored.Filled.ArrowBack, null) } })
    }) { pad ->
        Column(Modifier.padding(pad).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally) {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        ProviderLogo(Providers.QRIS, size = 34)
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f)) {
                            Text(q.merchantName, fontWeight = FontWeight.Bold)
                            Text("NMID ${q.nmid}", fontSize = 11.sp, color = Color.Gray)
                        }
                        StatusChip(o.status)
                    }
                    Spacer(Modifier.height(12.dp))
                    androidx.compose.foundation.Image(qr, "Kode QRIS", modifier = Modifier.size(260.dp))
                    Text(rupiah(o.amount), fontWeight = FontWeight.Bold, fontSize = 26.sp, color = RumayshoTeal)
                    Text("Berlaku ${countdown(remaining).drop(3)} lagi", color = Pending, fontWeight = FontWeight.SemiBold)
                }
            }
            Section("Cara bayar") {
                listOf("Buka aplikasi bank atau e-wallet yang mendukung QRIS (DANA, OVO, GoPay, ShopeePay, BCA mobile, BRImo, dan lainnya).",
                    "Pilih menu Scan / Bayar QRIS, lalu arahkan kamera ke kode di atas. Dari HP yang sama, simpan tangkapan layar lalu pilih \"unggah dari galeri\".",
                    "Pastikan nama merchant ${q.merchantName} dan nominal ${rupiah(o.amount)}, lalu masukkan PIN.",
                    "Halaman ini berpindah otomatis setelah pembayaran diterima.").forEachIndexed { i, t ->
                    Row(Modifier.padding(vertical = 3.dp)) { Text("${i + 1}.", Modifier.width(22.dp), color = Color.Gray); Text(t, fontSize = 13.sp) }
                }
            }
            OutlinedButton(onClick = { vm.simulateQrisScan(o) }, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Default.QrCodeScanner, null); Text("  Simulasi scan dari aplikasi lain (demo)")
            }
        }
    }
}

/** Render string QRIS (EMVCo) menjadi bitmap dengan ZXing. Koreksi error level M sesuai spesifikasi QRIS. */
private fun qrBitmap(content: String, size: Int): androidx.compose.ui.graphics.ImageBitmap {
    val hints = mapOf(com.google.zxing.EncodeHintType.ERROR_CORRECTION to com.google.zxing.qrcode.decoder.ErrorCorrectionLevel.M, com.google.zxing.EncodeHintType.MARGIN to 1)
    val m = com.google.zxing.qrcode.QRCodeWriter().encode(content, com.google.zxing.BarcodeFormat.QR_CODE, size, size, hints)
    val px = IntArray(size * size) { if (m[it % size, it / size]) android.graphics.Color.BLACK else android.graphics.Color.WHITE }
    return android.graphics.Bitmap.createBitmap(px, size, size, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
}

// ============================== Struk ==============================
@Composable
private fun ReceiptScreen(vm: PayViewModel) {
    BackHandler { vm.back() }
    val o = vm.current ?: return
    val spec = Providers.byMethod(o.method)
    Column(Modifier.fillMaxSize().background(Bg).statusBarsPadding().verticalScroll(rememberScrollState()).padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(24.dp))
        when (o.status) {
            "PAID" -> Icon(Icons.Default.CheckCircle, null, tint = Paid, modifier = Modifier.size(84.dp))
            "FAILED" -> Icon(Icons.Default.Cancel, null, tint = Failed, modifier = Modifier.size(84.dp))
            else -> CircularProgressIndicator(Modifier.size(64.dp), color = spec.brand())
        }
        Spacer(Modifier.height(12.dp))
        Text(when (o.status) { "PAID" -> "Pembayaran berhasil"; "FAILED" -> "Pembayaran gagal"; else -> "Menunggu konfirmasi ${spec.name}…" },
            fontWeight = FontWeight.Bold, fontSize = 22.sp)
        Text(rupiah(o.amount), fontWeight = FontWeight.Bold, fontSize = 30.sp, color = RumayshoTeal)
        Spacer(Modifier.height(16.dp))
        Section(null) {
            KeyValue("No. pesanan", o.id)
            KeyValue("Kelas", o.title)
            KeyValue("Metode", when { o.va != null -> "VA ${o.va.bank}"; o.qris != null -> "QRIS" + (o.qris.issuer?.let { " · $it" } ?: ""); else -> spec.name })
            KeyValue("Waktu pesan", formatTime(o.createdAt, "UTC"))
            o.paidAt?.let { KeyValue("Waktu bayar", formatTime(it, "UTC")) }
            if (spec.kind == Kind.WALLET && o.status == "PAID") KeyValue("Sisa saldo ${spec.name}", rupiah(vm.walletOf(spec)?.balance))
        }
        Spacer(Modifier.height(20.dp))
        Button(onClick = vm::back, modifier = Modifier.fillMaxWidth()) { Text(if (o.status == "PAID") "Mulai belajar" else "Kembali ke beranda") }
        TextButton(onClick = { vm.tab = Tab.ORDERS; vm.back() }) { Text("Lihat riwayat transaksi") }
    }
}

// ============================== Transaksi & Akun ==============================
@Composable
private fun OrdersTab(vm: PayViewModel) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item { Text("Riwayat transaksi", fontWeight = FontWeight.Bold, fontSize = 22.sp, modifier = Modifier.padding(bottom = 8.dp)) }
        if (vm.orders.isEmpty()) item { Text("Belum ada transaksi.", color = Color.Gray) }
        items(vm.orders, key = { it.id }) { o ->
            val spec = Providers.byMethod(o.method)
            Card(onClick = { vm.openOrder(o) }, colors = CardDefaults.cardColors(containerColor = Color.White)) {
                Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    ProviderLogo(spec)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(formatTime(o.createdAt, "UTC"), fontSize = 12.sp, color = Color.Gray, modifier = Modifier.weight(1f))
                            StatusChip(o.status)
                        }
                        Text(o.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Row {
                            Text(if (o.va != null) "VA ${o.va.bank}" else spec.label(), fontSize = 12.sp, color = Color.Gray, modifier = Modifier.weight(1f))
                            Text(rupiah(o.amount), fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AccountTab(vm: PayViewModel, openLog: () -> Unit) {
    val uri = LocalUriHandler.current
    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Akun", fontWeight = FontWeight.Bold, fontSize = 22.sp)
        Section(null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(48.dp).clip(CircleShape).background(RumayshoTeal), contentAlignment = Alignment.Center) { Text("A", color = Color.White, fontWeight = FontWeight.Bold) }
                Spacer(Modifier.width(12.dp))
                Column { Text(vm.customerName, fontWeight = FontWeight.Bold); Text("Santri Rumaysho Academy", fontSize = 12.sp, color = Color.Gray) }
            }
        }
        Section("Akun tertaut") {
            Providers.WALLETS.forEach { spec ->
                val w = vm.walletOf(spec)
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    ProviderLogo(spec)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(spec.name, fontWeight = FontWeight.SemiBold)
                        Text(if (w?.linked == true) "${w.phone} · ${rupiah(w.balance)}" else "Belum terhubung", fontSize = 12.sp, color = Color.Gray)
                    }
                    if (w?.linked == true) OutlinedButton(onClick = { vm.unlink(spec) }) { Text("Lepas") }
                    else Button(onClick = { vm.link(spec) }, colors = ButtonDefaults.buttonColors(containerColor = spec.brand())) { Text("Hubungkan") }
                }
            }
        }
        Text("Tentang integrasi", fontWeight = FontWeight.Bold)
        Providers.ALL.forEach { spec -> IntegrationCard(spec) { uri.openUri(it) } }
        OutlinedButton(onClick = openLog, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Default.Code, null); Text("  Log API (demo)") }
    }
}

@Composable
private fun IntegrationCard(spec: ProviderSpec, open: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Card(colors = CardDefaults.cardColors(containerColor = Color.White), modifier = Modifier.fillMaxWidth().animateContentSize()) {
        Row(Modifier.clickable { expanded = !expanded }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            ProviderLogo(spec)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(spec.label(), fontWeight = FontWeight.SemiBold)
                Text(spec.integration, fontSize = 12.sp, color = Color.Gray)
            }
            Icon(if (expanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore, null)
        }
        if (expanded) Column(Modifier.padding(start = 14.dp, end = 14.dp, bottom = 14.dp)) {
            spec.flowNotes.forEachIndexed { i, n -> Row(Modifier.padding(vertical = 2.dp)) { Text("${i + 1}.", Modifier.width(20.dp), color = Color.Gray); Text(n, fontSize = 13.sp) } }
            Spacer(Modifier.height(8.dp))
            Text("Endpoint", fontSize = 12.sp, color = Color.Gray)
            spec.endpoints.forEach { e ->
                Column(Modifier.padding(vertical = 3.dp)) {
                    Text(e.label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text(e.path, fontSize = 11.sp, fontFamily = FontFamily.Monospace, color = Color(0xFF37474F))
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { open(spec.docsUrl) }) { Text("Dokumentasi") }
                OutlinedButton(onClick = { open(spec.registerUrl) }) { Text("Registrasi") }
            }
        }
    }
}

// ============================== WebView penyedia ==============================
@SuppressLint("SetJavaScriptEnabled")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ProviderWeb(vm: PayViewModel, s: Screen.Web) {
    BackHandler { vm.closeWeb() }
    Scaffold(topBar = {
        TopAppBar(title = { Text(s.title) }, navigationIcon = { IconButton(onClick = vm::closeWeb) { Icon(Icons.Default.Close, null) } },
            actions = { if (s.purpose is Purpose.BankSimulator || s.purpose is Purpose.QrisSimulator) TextButton(onClick = vm::closeWeb) { Text("Selesai") } })
    }) { pad ->
        AndroidView(modifier = Modifier.padding(pad).fillMaxSize(), factory = { ctx ->
            WebView(ctx).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                        val url = request.url.toString()
                        if (url.startsWith("rumayshoacademy://")) { vm.onReturn(Uri.parse(url), s.purpose); return true }
                        return false
                    }
                }
                loadUrl(s.url)
            }
        })
    }
}

// ============================== Log API ==============================
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ApiLogSheet(vm: PayViewModel, onDismiss: () -> Unit) {
    DisposableEffect(Unit) { val job = vm.pollTrace(); onDispose { job.cancel() } }
    var filter by remember { mutableStateOf<String?>(null) }
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = Color.White) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 24.dp)) {
            Text("Log API", fontWeight = FontWeight.Bold, fontSize = 18.sp)
            Text("Panggilan antara backend Rumaysho dan penyedia. ↑ backend → penyedia, ↓ penyedia → backend.", fontSize = 12.sp, color = Color.Gray)
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(selected = filter == null, onClick = { filter = null }, label = { Text("Semua") })
                Providers.ALL.forEach { p -> FilterChip(selected = filter == p.code, onClick = { filter = p.code }, label = { Text(p.name) }) }
            }
            val rows = vm.trace.filter { filter == null || it.provider == filter }
            if (rows.isEmpty()) Text("Belum ada panggilan. Coba hubungkan wallet atau bayar.", color = Color.Gray)
            LazyColumn(Modifier.heightIn(max = 460.dp)) {
                items(rows, key = { it.id }) { t ->
                    val spec = Providers.byCode(t.provider)
                    Row(Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(if (t.dir == "out") "↑" else "↓", fontWeight = FontWeight.Bold, fontSize = 18.sp,
                            color = if (t.dir == "out") RumayshoTeal else Color(0xFF6D4C9F), modifier = Modifier.width(20.dp))
                        Column(Modifier.weight(1f)) {
                            Text("${t.method} ${t.path.replace(Regex("^/(mock|snap)/\\w+"), "")}", fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                            Text("${spec?.name ?: t.provider} · ${formatTime(t.at, "UTC", "HH:mm:ss")} · ${t.message.ifBlank { "HTTP ${t.status}" }}", fontSize = 11.sp, color = Color.Gray)
                        }
                        val ok = t.status in 200..299
                        Text(t.code.ifBlank { t.status.toString() }, fontSize = 11.sp, fontFamily = FontFamily.Monospace,
                            color = if (ok) Paid else Failed, modifier = Modifier.border(1.dp, if (ok) Paid else Failed, RoundedCornerShape(4.dp)).padding(horizontal = 4.dp))
                    }
                    HorizontalDivider(color = Color(0xFFEEEEEE))
                }
            }
        }
    }
}

// ============================== Komponen kecil ==============================
@Composable
fun ProviderLogo(spec: ProviderSpec, size: Int = 42) {
    Box(Modifier.size(size.dp).clip(RoundedCornerShape((size / 4).dp)).background(spec.brand()), contentAlignment = Alignment.Center) {
        Text(spec.name.filter { it.isLetter() }.take(3).uppercase(), color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = (size / 3.3).sp)
    }
}

@Composable
private fun Section(title: String?, content: @Composable ColumnScope.() -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = Color.White), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp)) {
            if (title != null) { Text(title, fontWeight = FontWeight.Bold); Spacer(Modifier.height(10.dp)) }
            content()
        }
    }
}

@Composable
private fun KeyValue(k: String, v: String, bold: Boolean = false) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Text(k, color = Color.Gray, modifier = Modifier.weight(1f))
        Text(v, fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.End, modifier = Modifier.weight(1.4f))
    }
}

@Composable
private fun StatusChip(status: String) {
    val (label, color) = when (status) { "PAID" -> "Berhasil" to Paid; "FAILED" -> "Gagal" to Failed; else -> "Menunggu" to Pending }
    Text(label, color = color, fontSize = 11.sp, fontWeight = FontWeight.SemiBold,
        modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(color.copy(alpha = .12f)).padding(horizontal = 8.dp, vertical = 2.dp))
}

private fun parseTime(iso: String, tz: String): Long = runCatching {
    SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).apply { timeZone = TimeZone.getTimeZone(tz) }.parse(iso.take(19))!!.time
}.getOrDefault(0L)

fun formatTime(iso: String, sourceTz: String, pattern: String = "d MMM yyyy, HH:mm"): String {
    val ms = parseTime(iso, sourceTz)
    if (ms == 0L) return iso
    return SimpleDateFormat(pattern, Locale("id", "ID")).apply { timeZone = TimeZone.getTimeZone("Asia/Jakarta") }.format(ms)
}

private fun countdown(ms: Long): String {
    val s = ms / 1000
    return "%02d:%02d:%02d".format(s / 3600, (s % 3600) / 60, s % 60)
}
