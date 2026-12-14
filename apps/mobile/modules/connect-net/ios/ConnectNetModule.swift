import ExpoModulesCore
import Foundation

struct ConnectNetFile: Record {
  @Field var uri: String = ""
  @Field var name: String = "file"
  @Field var type: String = "application/octet-stream"
  @Field var fields: [String: String] = [:]
}

/**
 Requests over numbered connections ("lines"). iPhone sends everything to a server over one connection and keeps using
 it after it has gone silent (phone slept, Wi-Fi ↔ mobile data) — for minutes. A new line number = a new URLSession =
 a new connection, so the app can simply move on. src/lib/transport.ts decides when.
 */
public final class ConnectNetModule: Module {
  private let lock = NSLock()
  private var lines: [Int: URLSession] = [:]
  private var tasks: [String: URLSessionTask] = [:]

  private static func open() -> URLSession {
    let c = URLSessionConfiguration.ephemeral
    c.httpShouldSetCookies = false // the session cookie is set by hand, as before
    c.httpCookieAcceptPolicy = .never
    c.httpCookieStorage = nil
    c.urlCache = nil
    c.requestCachePolicy = .reloadIgnoringLocalCacheData
    c.waitsForConnectivity = false
    c.timeoutIntervalForRequest = 60
    c.timeoutIntervalForResource = 180
    return URLSession(configuration: c)
  }

  /// Call with the lock held.
  private func session(_ line: Int) -> URLSession {
    if let s = lines[line] { return s }
    if let newest = lines.keys.max(), line < newest { return lines[newest]! } // already closed: use the newest
    let s = ConnectNetModule.open()
    lines[line] = s
    // Keep the one before it: its requests may still be answered. Older ones finish and close.
    for old in lines.keys where old < line - 1 {
      lines.removeValue(forKey: old)?.finishTasksAndInvalidate()
    }
    return s
  }

  private static func quoted(_ s: String) -> String {
    return s.replacingOccurrences(of: "\r", with: " ").replacingOccurrences(of: "\n", with: " ").replacingOccurrences(of: "\"", with: "%22")
  }

  private static func multipart(_ f: ConnectNetFile, boundary: String) throws -> Data {
    guard let url = URL(string: f.uri), url.isFileURL else { throw URLError(.fileDoesNotExist) }
    var d = Data()
    for (k, v) in f.fields {
      d.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(quoted(k))\"\r\n\r\n\(v)\r\n".utf8))
    }
    d.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(quoted(f.name))\"\r\nContent-Type: \(quoted(f.type))\r\n\r\n".utf8))
    d.append(try Data(contentsOf: url))
    d.append(Data("\r\n--\(boundary)--\r\n".utf8))
    return d
  }

  public func definition() -> ModuleDefinition {
    Name("ConnectNet")

    AsyncFunction("request") { (line: Int, id: String, url: URL, method: String, headers: [String: String], body: String?, file: ConnectNetFile?, promise: Promise) in
      var r = URLRequest(url: url)
      r.httpMethod = method
      r.httpShouldHandleCookies = false
      for (k, v) in headers { r.setValue(v, forHTTPHeaderField: k) }
      if let file {
        let boundary = "connect-\(UUID().uuidString)"
        do {
          r.httpBody = try ConnectNetModule.multipart(file, boundary: boundary)
        } catch {
          promise.reject("ERR_FILE", "couldn't read the file")
          return
        }
        r.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
      } else if let body {
        r.httpBody = Data(body.utf8)
      }
      self.lock.lock()
      // The whole answer is collected before this runs: an answer cut off half-way never counts as one
      let task = self.session(line).dataTask(with: r) { data, response, error in
        self.lock.lock()
        self.tasks.removeValue(forKey: id)
        self.lock.unlock()
        guard error == nil, let http = response as? HTTPURLResponse else {
          promise.reject("ERR_NETWORK", error?.localizedDescription ?? "no answer")
          return
        }
        var out: [String: String] = [:]
        for (k, v) in http.allHeaderFields { out[String(describing: k).lowercased()] = String(describing: v) }
        promise.resolve(["status": http.statusCode, "text": String(decoding: data ?? Data(), as: UTF8.self), "headers": out] as [String: Any])
      }
      self.tasks[id] = task
      self.lock.unlock()
      task.resume()
    }

    Function("cancel") { (id: String) in
      self.lock.lock()
      let task = self.tasks.removeValue(forKey: id)
      self.lock.unlock()
      task?.cancel()
    }

    OnDestroy {
      self.lock.lock()
      let all = Array(self.lines.values)
      self.lines = [:]
      self.tasks = [:]
      self.lock.unlock()
      all.forEach { $0.invalidateAndCancel() }
    }
  }
}
