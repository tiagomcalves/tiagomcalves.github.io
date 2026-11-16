---
date: '2026-11-15T15:15:56Z'
draft: false
title: "Don't rely on 'last modified' file attribute"
tags: ["C++", "Windows API"]
cover:
  image: "dont-rely-on-last-modified-thumbnail.png"
  # can also paste direct link from external site
  # ex. https://i.ibb.co/K0HVPBd/paper-mod-profilemode.png
  alt: "dont-rely-on-last-modified-thumbnail"
  relative: false # To use relative path for cover image, used in hugo Page-bundles
---

I was learning the fundamentals of OpenGL when I decided to write a "hot reload" for the shader code.

I was naively relying on the "last modified" timestamp file attribute from the Windows API, which apparently you shouldn't.
I was updating the data member too soon when comparing the saved timestamp and the current one:

```cpp
bool wasFileModified()
{
    WIN32_FILE_ATTRIBUTE_DATA data {};

    if (!GetFileAttributesExA(m_file, GetFileExInfoStandard, &data))
    {
        std::cerr << "Error: " << m_file << " is not accessible\n";
        return false;
    }

    if (const LONG result = CompareFileTime(&m_lastModified, &data.ftLastWriteTime); result >= 0)
    {
        return false;
    }

    std::cout << "shader src was edited, reloading...\n";
    return readFile(data.ftLastWriteTime);
}
```

On my readFile() method, I was assuming that it would read the newly edited version:
```cpp
std::ifstream inputShaderFile{m_file};
std::string shaderCode{std::istreambuf_iterator<char>(inputShaderFile), std::istreambuf_iterator<char>()};

m_src = std::move(shaderCode);
std::cout << "New Shader Code:\n" << m_src << "\n";
return true;
```

What was weirder for debugging was the fact that, when editing the shader source file with Notepad++,
it would properly read the new edited file and compile, and yet, it would fail if edited through CLion.

Here is what would happen if I edited the file in Notepad++
```txt
shader src was edited, reloading...
New Shader Code:
    ... shadercode here ...
```

and this is the result when editing the same text file with CLion:
```
shader src was edited, reloading...
New Shader Code:

ERROR::SHADER::PROGRAM::LINKING ERROR
ERROR: Linking fragment stage: Missing entry point: Each stage requires one entry point
```

Changing `readFile()` to check for an empty string nearly solves it:
```cpp
if (shaderCode.empty())
{
    std::cout << "Failed to read src\n";
    return false;
}

m_src = std::move(shaderCode);
m_lastModified = newModifiedTime;
std::cout << "New Shader Code:\n" << m_src << "\n";
return true;
``` 

Now editing with CLion shows that it went through the render loop 2 times until it was able to properly read the file
(it actually can loop 3 times if I remove std::cout messages, those take some of the time budget for the frame to render)

```txt
shader src was edited, reloading...
Failed to read src
shader src was edited, reloading...
New Shader Code:
... shadercode here ...
```


Some text editors can do basic things wildly differently, here are the events when saving a file in CLion, including the check and creation of a backup file `.glsl~`

(Note: I filtered out QueryOpen events to remove noise from the image)

![procmon-clion64-glsl-full](images/procmon-clion64-glsl-and-backup.png)

Filtering out events related to the backup file is a bit easier on the eyes:

![procmon-clion64-glsl-filtered](images/procmon-clion64-glsl-only.png)

For comparison, here are the events when editing the file in Notepad++

![procmon-notepadplusplus-glsl](images/procmon-notepadplusplus-glsl.png)

(Notepad++ also has a backup routine which saves a temporary backup in your APPDATA Roaming directory after a few seconds, it deletes that backup when you save your edited file. I edited and saved that file too quickly and did not trigger that routine.)


The first event call that CLion performs which actually modifies the file is SetEndOfFileInformationFile, which simply sets EOF where the pointer currently sits.
If it sits at the beginning, it will set EndOfFile at 0.

![procmon-clion64-glsl-SetEndOfFileInformationFile](images/procmon-clion64-glsl-SetEndOfFileInformationFile.png)

That call alone is enough to change the "Last Modified" timestamp.
You can test that with "CompareFileTime(&before_filetime, &after_filetime);

```cpp
#include <filesystem>
#include <iostream>
#include <Windows.h>

int main()
{
    std::cout << std::filesystem::current_path() << "\n";
    
    const HANDLE hFile = CreateFileA("another_shader.glsl", GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    
    if (hFile == INVALID_HANDLE_VALUE)
    {
        std::cout << "Unable to open file, error: " << GetLastError() << '\n';
        return 1;
    }

    std::cout << "File opened successfully!\n";
    
    FILETIME lastWriteTime;
    GetFileTime(hFile, nullptr, nullptr, &lastWriteTime);
        
    SetFilePointer(hFile, 0, nullptr, FILE_BEGIN);
    SetEndOfFile(hFile);
    
    FILETIME currentWriteTime;
    GetFileTime(hFile, nullptr, nullptr, &currentWriteTime);
    const LONG result = CompareFileTime(&lastWriteTime, &currentWriteTime);
    
    std::cout << result << "\n";
    
    CloseHandle(hFile);
    
    return 0;
}
```

Result:
```
E:\Repositories\opengl-shader-hotreload\shaders>truncate_file.exe
"E:\\Repositories\\opengl-shader-hotreload\\shaders"
File opened successfully!
-1
```

[-1 on CompareFileTime means that first timestamp is earlier that second timestamp](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-comparefiletime#return-value)

![procmon-truncate_file.exe](images/procmon-truncate_file.png)


Even then, I am not sure if there is ever a point where I am able to read the file mid-writing, which is another problem...
I guess I can always verify if the shader compiler was successful.


### another rabbit hole

I tried to make it portable by using std::filesystem and for some reason it can cycle the frame fast enough to catch a modified timestamp 3 times (when editing with CLion).
The last string read is equal to the second, so a string comparison on readFile fixes that, but it seems strange to be able to cycle it faster than by using Windows API.
```cpp
bool wasFileModified()
{
    std::error_code err;
    std::filesystem::file_time_type lastTimeModified = std::filesystem::last_write_time(m_file, err);

    if (err)
    {
        std::cerr << "Error: " << m_file << " is not accessible\n";
        return false;
    }

    if ( m_lastModified == lastTimeModified )
        return false;

    std::cout << "shader src was edited, reloading...\n";
    return readFile(lastTimeModified);
}
```

```txt
shader src was edited, reloading...
Failed to read src
shader src was edited, reloading...
New Shader Code:
... shadercode here ...
shader src was edited, reloading...
New Shader Code:
... shadercode here ...
```

I am stumped and already too deep into this


...


...


So I made a macro to edit the file and save, 100 times and measure it with both approaches.
Here is the macro, written in Ahk

```ahk
#Requires AutoHotkey v2.0

#n::
{
    i := 0
    while i < 50
    {
        Send "^z"
        Send "^s"
        Sleep(500)
        Send "^+z"
        Send "^s"
        Sleep(500)
        i++
    }
}
```

#### filesystem approach
```txt
sample of 100 values:
0.9626 1.2741 0.9778 1.6662 1.0674 1.0496 4.1009 1.4864 1.0628 2.4315 0.9249 1.619 18.1638 1.6697 18.1802 1.7786 20.1261
 2.2153 0.9506 1.8062 1.2504 2.1114 0.9417 2.1287 17.7828 1.772 0.9889 1.9274 1.0156 1.4695 1.1649 1.7168 0.9388 1.5094
19.2914 1.9891 1.0842 1.6048 21.4245 2.1995 16.3099 6.2478 1.0815 1.7729 16.7841 1.6603 21.682 1.7939 3.4097 1.6105 0.94
87 1.1185 1.2063 1.5726 0.9635 1.7384 12.9325 1.6569 19.6272 1.6417 18.465 1.545 0.9557 2.6238 19.2429 1.6334 21.6264 1.
7416 17.2516 1.7571 1.0886 1.1599 21.7385 1.5513 6.9808 1.7772 0.9336 1.8627 0.9916 1.5662 18.2193 1.2534 13.6995 1.6497
 18.4681 1.2841 1.1318 1.7281 1.2767 1.1543 0.9532 1.7738 1.6079 1.1051 12.3669 1.6005 5.7933 1.5592 0.9964 1.5808
 avr: 4.99279
 
sample of 100 values:
20.467 1.146 0.9567 1.4674 1.1286 1.6941 1.0426 1.4938 1.109 1.9679 1.1165 1.3452 11.6533 1.5063 1.1481 1.1293 1.1053 1.
7972 0.9361 2.1114 14.1433 1.6108 0.953 1.5461 0.9427 1.5045 0.9645 2.0248 1.0293 1.2725 0.959 1.7358 15.088 1.9025 0.83
78 1.8058 1.0822 1.7547 17.918 1.7072 19.7336 1.6081 0.9712 1.8287 0.9163 1.6057 1.2512 1.6154 0.9675 1.3892 8.0482 1.37
45 20.7604 2.2785 15.7112 1.9463 0.9667 1.9074 20.1875 1.3834 15.0211 1.7542 2.2362 1.2102 0.9221 2.6818 0.9835 1.4936 1
.0612 1.8384 1.2887 1.0503 1.1896 1.8529 0.9527 1.9524 1.0331 1.5289 1.7145 2.3013 1.0179 1.0928 12.1149 1.4637 1.0444 1
.8978 1.0288 1.5793 1.1727 1.5773 16.9717 1.6937 0.9638 1.6489 1.2468 1.4246 1.2632 1.6672 63.196 1.076
 avr: 3.92763
 
sample of 100 values:
18.1124 1.8167 1.0973 1.6153 14.199 1.5543 1.1718 1.7056 4.2757 2.1164 1.1607 2.2933 1.0556 1.9537 19.8552 1.5354 0.9922
 1.9906 1.1292 1.5695 1.0992 1.9189 21.4178 1.9561 1.0595 2.4595 1.031 1.5672 19.8834 1.4958 20.7944 2.2823 1.0068 1.939
1 1.0352 1.5601 0.9617 2.6017 1.0187 1.8774 19.8086 1.638 20.1661 1.475 11.1361 1.6792 5.262 1.7314 1.0517 2.1559 1.0061
 1.6972 1.3257 1.5865 20.1266 1.4271 21.4676 2.0207 21.1294 1.5306 0.9714 2.0513 1.2227 1.4798 1.1454 1.7268 1.1044 1.44
8 1.2064 1.4321 1.1179 2.0425 1.3523 1.3834 1.8831 14.9005 2.1083 14.6761 1.7813 1.0983 2.2948 0.9571 1.4084 16.7622 1.8
804 18.1054 1.757 1.1359 1.4938 20.5237 1.9554 1.5788 2.5592 1.153 1.657 18.5907 1.4537 20.913 1.7832 18.6993
 avr: 5.02381

avr of averages: 4.648 ms
```


#### Windows API
```txt
sample of 100 values:
19.6294 0.9388 20.4272 1.1683 0.9112 1.5349 1.0331 0.9619 0.9563 0.9584 20.0193 24.3352 14.8094 17.634 1.5785 5.6437 1.1
96 1.5898 1.1478 1.0743 8.2529 26.6932 1.0427 0.9473 1.0362 1.0275 1.0177 0.9543 1.1832 1.0174 1.1047 10.0845 1.2591 1.0
003 19.8757 1.0355 0.9828 18.1018 6.5882 16.7943 18.1752 1.2861 0.998 18.199 0.9646 0.9551 0.964 0.9717 1.0844 0.9043 1.
1188 17.5468 1.038 1.0321 16.4262 21.19 0.9834 9.5207 19.841 19.4236 6.0186 10.9964 18.1936 0.989 1.0348 0.9451 6.7311 0
.9326 1.1681 1.481 1.345 0.9331 17.4492 1.0185 1.5083 0.9739 21.3469 20.6008 1.2539 0.9402 1.4584 1.1121 1.0372 0.9496 2
0.4159 18.0273 5.6989 21.1906 1.0955 1.7098 0.9425 19.4662 0.9823 20.4591 1.0624 1.6563 0.9252 10.1157 1.0127 1.0182
 avr: 6.56366
 
sample of 100 values:
16.5626 0.9709 0.9662 0.9735 0.9909 0.9254 7.1619 8.3724 19.8911 17.2011 16.2995 20.7349 1.3442 14.3424 34.7942 5.3489 3
.793 15.5491 1.0253 1.0748 1.0376 9.0645 6.7699 30.0602 15.1403 21.2174 22.715 1.0311 3.9451 0.9967 0.9451 1.0385 0.9466
 0.9396 6.8447 10.5368 3.4349 1.0004 7.4303 1.058 1.0111 1.2333 4.2941 0.964 1.0539 0.9305 0.995 1.2276 0.9404 1.1187 10
.2547 5.783 16.6065 21.2503 18.3619 19.1356 1.2533 0.9793 5.0083 1.049 1.0299 1.1039 11.6668 3.5959 1.0762 1.1657 11.742
4 0.9354 21.6084 6.3003 17.3932 20.4617 0.9847 0.9277 19.2522 0.9563 13.6513 1.0632 11.4487 0.9806 20.0343 10.9629 5.467
4 0.9444 6.0254 20.635 0.9852 11.5369 9.663 0.9865 21.3199 1.1519 11.2284 20.3321 17.5565 19.5664 21.5007 1.0392 6.9279
19.3964
 avr: 8.2253
 
sample of 100 values:
0.9841 1.0182 1.1836 3.5753 1.8727 1.3446 20.8336 16.499 1.0132 1.0248 1.1182 21.4562 18.8231 1.0589 0.9488 1.3081 1.138
4 1.0489 21.1279 1.5125 16.2946 1.019 7.6225 1.4331 1.3868 1.3833 20.3275 9.3348 0.9268 11.2422 0.9885 1.0496 7.3687 1.0
937 1.1811 8.0182 1.1548 1.3839 14.8643 1.3572 0.9644 17.6583 19.1998 0.95 3.6457 1.0198 1.5669 17.5583 1.099 14.8269 19
.892 17.6204 1.1083 1.6199 4.9427 18.0502 0.9249 1.3694 1.0771 15.8933 0.9496 21.9761 17.7864 17.1459 0.9405 1.3129 1.36
12 1.527 15.319 17.0247 14.4622 1.5819 0.9572 1.0913 1.103 19.5595 0.9507 1.6142 1.2299 1.381 0.9567 0.9585 1.0792 2.145
5 1.6978 1.4019 14.8421 1.4235 15.1282 1.0614 0.97 0.9682 5.443 20.9826 1.0041 1.3089 1.1688 0.9169 1.1939 1.5723
 avr: 6.04806
 
avr of averages: 6.946 ms
```


I'm a bit skeptical that std::filesystem is faster than the Windows API when checking a file's last-modified timestamp, but I think I've pushed this about as far as I can, at least to the best of my knowledge. 

(tested with MSVC 19.50.35729.0)